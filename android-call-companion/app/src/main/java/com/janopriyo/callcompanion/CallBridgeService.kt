package com.janopriyo.callcompanion

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.provider.CallLog
import android.telecom.PhoneAccountHandle
import android.telecom.TelecomManager
import android.telephony.PhoneStateListener
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import android.telephony.TelephonyManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class CallBridgeService : Service() {

    companion object {
        @Volatile
        var isRunning: Boolean = false
        @Volatile
        var lastDebugStatus: String = "Idle"
        private const val CHANNEL_ID = "Janopriyo_call_companion"
        private const val NOTIF_ID = 7002
    }

    private val client = OkHttpClient.Builder()
        .pingInterval(25, TimeUnit.SECONDS)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private val executor = Executors.newSingleThreadScheduledExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    private var serverUrl: String = ""
    private var deviceToken: String = ""
    private var simNumber: String = ""
    private var webSocket: WebSocket? = null
    private var lastDialedCallId: String? = null
    private var lastDialedPhone: String? = null
    private var lastDialedAtMs: Long = 0L
    private var lastDialedSimSlot: Int = 0
    private var lastSentSmsId: String? = null

    private var callWasActive: Boolean = false
    private var activeDirection: String = "outbound"
    private var activePhone: String = ""
    private var activeAnsweredAtMs: Long = 0L

    @Volatile
    private var pusherConnected: Boolean = false
    private var lastHeartbeatAtMs: Long = 0L
    private var lastLiveKey: String = ""
    private var lastLiveAtMs: Long = 0L

    private var telephonyManager: TelephonyManager? = null
    @Suppress("DEPRECATION")
    private val phoneListener = object : PhoneStateListener() {
        @Deprecated("Deprecated in Java")
        override fun onCallStateChanged(state: Int, phoneNumber: String?) {
            when (state) {
                TelephonyManager.CALL_STATE_RINGING -> {
                    callWasActive = true
                    activeDirection = "inbound"
                    activeAnsweredAtMs = 0L
                    if (!phoneNumber.isNullOrBlank()) {
                        activePhone = phoneNumber.trim()
                    }
                    publishLiveCallEvent("ringing", "inbound", activePhone, 0, 0)
                }
                TelephonyManager.CALL_STATE_OFFHOOK -> {
                    if (!callWasActive) {
                        // Direct outgoing call initiated from phone
                        callWasActive = true
                        activeDirection = "outbound"
                    }
                    if (!phoneNumber.isNullOrBlank()) {
                        activePhone = phoneNumber.trim()
                    } else if (activePhone.isBlank() && !lastDialedPhone.isNullOrBlank() &&
                        (System.currentTimeMillis() - lastDialedAtMs < 60_000L)
                    ) {
                        activePhone = lastDialedPhone!!
                    }
                    activeAnsweredAtMs = System.currentTimeMillis()
                    publishLiveCallEvent("answered", activeDirection, activePhone, lastDialedSimSlot, 0)
                }
                TelephonyManager.CALL_STATE_IDLE -> {
                    if (callWasActive) {
                        callWasActive = false
                        val durSec = if (activeAnsweredAtMs > 0L) {
                            ((System.currentTimeMillis() - activeAnsweredAtMs) / 1000L).toInt().coerceAtLeast(0)
                        } else 0
                        val endedPhone = activePhone
                        val endedDir = activeDirection
                        activeAnsweredAtMs = 0L
                        activePhone = ""
                        publishLiveCallEvent("ended", endedDir, endedPhone, lastDialedSimSlot, durSec)
                        // Wait 2.5s so Android finishes writing the CallLog row
                        mainHandler.postDelayed({ syncLatestCallFromDevice() }, 2500L)
                    }
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        createNotificationChannel()
        startForeground(NOTIF_ID, buildNotification("Connected — ready for calls & two-way SMS"))

        val prefs = getSharedPreferences("jn_call_prefs", Context.MODE_PRIVATE)
        serverUrl = prefs.getString("server_url", "")?.trim()?.trimEnd('/') ?: ""
        deviceToken = prefs.getString("device_token", "")?.trim() ?: ""
        simNumber = prefs.getString("sim_number", "")?.trim() ?: ""

        registerCallStateListener()

        executor.execute { bootstrapAndConnect() }
        // Smart heartbeat: checks every 45s; skips network call for 3 mins when Pusher WebSocket is live (saves 90%+ Vercel calls)
        executor.scheduleWithFixedDelay({ pollHeartbeat() }, 45, 45, TimeUnit.SECONDS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val prefs = getSharedPreferences("jn_call_prefs", Context.MODE_PRIVATE)
        val newUrl = prefs.getString("server_url", "")?.trim()?.trimEnd('/') ?: ""
        val newTok = prefs.getString("device_token", "")?.trim() ?: ""
        val newSim = prefs.getString("sim_number", "")?.trim() ?: ""
        if (newUrl != serverUrl || newTok != deviceToken || newSim != simNumber) {
            serverUrl = newUrl
            deviceToken = newTok
            simNumber = newSim
            executor.execute { bootstrapAndConnect() }
        }
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        val prefs = getSharedPreferences("jn_call_prefs", Context.MODE_PRIVATE)
        if (prefs.getBoolean("is_enabled", false)) {
            try {
                val restartIntent = Intent(this, ServiceRestartReceiver::class.java).apply {
                    action = "com.janopriyo.callcompanion.RESTART_SERVICE"
                }
                val pi = PendingIntent.getBroadcast(
                    this,
                    7009,
                    restartIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager
                am?.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 2000L, pi)
            } catch (_: Exception) {}
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        isRunning = false
        try {
            @Suppress("DEPRECATION")
            telephonyManager?.listen(phoneListener, PhoneStateListener.LISTEN_NONE)
        } catch (_: Exception) {}
        webSocket?.close(1000, "Service stopped")
        executor.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    @Suppress("DEPRECATION")
    private fun registerCallStateListener() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            return
        }
        telephonyManager = getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        telephonyManager?.listen(phoneListener, PhoneStateListener.LISTEN_CALL_STATE)
    }

    @SuppressLint("MissingPermission")
    private fun detectSimCardsJson(): String {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            return ""
        }
        return try {
            val sm = getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as? SubscriptionManager
                ?: return ""
            val list = sm.activeSubscriptionInfoList ?: return ""
            val arr = JSONArray()
            for (info in list) {
                val obj = JSONObject().apply {
                    put("slot", info.simSlotIndex + 1)
                    put("carrier", (info.carrierName ?: info.displayName ?: "SIM ${info.simSlotIndex + 1}").toString())
                    @Suppress("DEPRECATION")
                    put("number", info.number ?: "")
                    put("subscriptionId", info.subscriptionId)
                }
                arr.put(obj)
            }
            if (arr.length() > 0) arr.toString() else ""
        } catch (_: Exception) {
            ""
        }
    }

    @SuppressLint("MissingPermission")
    private fun resolveSubscriptionId(simSlot: Int): Int? {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            return null
        }
        return try {
            val sm = getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as? SubscriptionManager
                ?: return null
            val list = sm.activeSubscriptionInfoList ?: return null
            if (simSlot > 0) {
                list.firstOrNull { it.simSlotIndex == simSlot - 1 }?.subscriptionId
            } else {
                val defId = SubscriptionManager.getDefaultSmsSubscriptionId()
                if (defId != SubscriptionManager.INVALID_SUBSCRIPTION_ID && defId > 0) defId
                else list.firstOrNull()?.subscriptionId
            }
        } catch (_: Exception) {
            null
        }
    }

    @SuppressLint("MissingPermission")
    private fun resolvePhoneAccountHandle(simSlot: Int): PhoneAccountHandle? {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            return null
        }
        return try {
            val telecom = getSystemService(Context.TELECOM_SERVICE) as? TelecomManager ?: return null
            val accounts = telecom.callCapablePhoneAccounts ?: return null
            if (simSlot > 0) {
                val idx = simSlot - 1
                if (idx in accounts.indices) accounts[idx] else accounts.firstOrNull()
            } else {
                telecom.getDefaultOutgoingPhoneAccount("tel") ?: accounts.firstOrNull()
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun updateLiveStatus(msg: String) {
        lastDebugStatus = msg
        try {
            val nm = getSystemService(NotificationManager::class.java)
            nm?.notify(NOTIF_ID, buildNotification(msg))
        } catch (_: Exception) {}
    }

    private fun publishLiveCallEvent(
        state: String,
        direction: String,
        phone: String,
        simSlot: Int,
        durationSeconds: Int
    ) {
        if (serverUrl.isEmpty() || deviceToken.isEmpty()) return
        if (phone.isBlank() && state != "ended") return
        val dedupKey = "$state|${phone.takeLast(10)}"
        val now = System.currentTimeMillis()
        if (dedupKey == lastLiveKey && (now - lastLiveAtMs) < 3000L) return
        lastLiveKey = dedupKey
        lastLiveAtMs = now
        executor.execute {
            try {
                val payload = JSONObject().apply {
                    put("state", state)
                    put("direction", direction)
                    put("phone", phone.ifBlank { lastDialedPhone ?: "Unknown" })
                    if (!lastDialedCallId.isNullOrEmpty()) put("callId", lastDialedCallId)
                    if (simSlot > 0) put("simSlot", simSlot)
                    put("durationSeconds", durationSeconds)
                }
                val req = Request.Builder()
                    .url("$serverUrl/api/calls/live-event")
                    .addHeader("x-device-token", deviceToken)
                    .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
                    .build()
                client.newCall(req).execute().close()
            } catch (_: Exception) {}
        }
    }

    private fun bootstrapAndConnect() {
        if (serverUrl.isEmpty() || deviceToken.isEmpty()) return
        try {
            val simsJson = detectSimCardsJson()
            val req = Request.Builder()
                .url("$serverUrl/api/calls/pending?config=1")
                .addHeader("x-device-token", deviceToken)
                .addHeader("x-device-name", "${Build.MANUFACTURER} ${Build.MODEL}")
                .apply {
                    if (simNumber.isNotEmpty()) addHeader("x-device-phone", simNumber)
                    if (simsJson.isNotEmpty()) addHeader("x-device-sims", simsJson)
                }
                .get()
                .build()

            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return
                lastHeartbeatAtMs = System.currentTimeMillis()
                val json = JSONObject(resp.body?.string() ?: "{}")
                val pending = json.optJSONObject("pendingCall")
                if (pending != null) {
                    triggerDial(
                        pending.optString("callId"),
                        pending.optString("phone"),
                        pending.optInt("simSlot", 0),
                        pending.optBoolean("speakerOn", false)
                    )
                }
                val pendingSms = json.optJSONObject("pendingSms")
                if (pendingSms != null) {
                    triggerSendSms(
                        pendingSms.optString("smsId"),
                        pendingSms.optString("phone"),
                        pendingSms.optString("message"),
                        pendingSms.optInt("simSlot", 0)
                    )
                }
                val pusher = json.optJSONObject("pusher")
                if (pusher != null) {
                    val key = pusher.optString("key")
                    val cluster = pusher.optString("cluster", "ap2")
                    val channel = pusher.optString("channel")
                    if (key.isNotEmpty() && channel.isNotEmpty()) {
                        connectPusher(key, cluster, channel)
                    }
                }
            }
        } catch (_: Exception) {}
    }

    private fun pollHeartbeat() {
        if (serverUrl.isEmpty() || deviceToken.isEmpty()) return
        // If Pusher dropped (e.g. Wi-Fi <-> Mobile Data switch), re-bootstrap to restore WebSocket immediately
        if (!pusherConnected) {
            bootstrapAndConnect()
            return
        }
        // When Pusher WebSocket is connected, only send lightweight keepalive heartbeat every 3 minutes
        if ((System.currentTimeMillis() - lastHeartbeatAtMs) < 180_000L) {
            return
        }
        try {
            val simsJson = detectSimCardsJson()
            val req = Request.Builder()
                .url("$serverUrl/api/calls/pending")
                .addHeader("x-device-token", deviceToken)
                .addHeader("x-device-name", "${Build.MANUFACTURER} ${Build.MODEL}")
                .apply {
                    if (simNumber.isNotEmpty()) addHeader("x-device-phone", simNumber)
                    if (simsJson.isNotEmpty()) addHeader("x-device-sims", simsJson)
                }
                .get()
                .build()

            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return
                lastHeartbeatAtMs = System.currentTimeMillis()
                val json = JSONObject(resp.body?.string() ?: "{}")
                val pending = json.optJSONObject("pendingCall")
                if (pending != null) {
                    triggerDial(
                        pending.optString("callId"),
                        pending.optString("phone"),
                        pending.optInt("simSlot", 0),
                        pending.optBoolean("speakerOn", false)
                    )
                }
                val pendingSms = json.optJSONObject("pendingSms")
                if (pendingSms != null) {
                    triggerSendSms(
                        pendingSms.optString("smsId"),
                        pendingSms.optString("phone"),
                        pendingSms.optString("message"),
                        pendingSms.optInt("simSlot", 0)
                    )
                }
            }
        } catch (_: Exception) {}
    }

    private fun connectPusher(key: String, cluster: String, channel: String) {
        webSocket?.close(1000, "Reconnecting")
        val wsUrl = "wss://ws-$cluster.pusher.com/app/$key?protocol=7&client=android&version=1.0&flash=false"
        val req = Request.Builder().url(wsUrl).build()
        webSocket = client.newWebSocket(req, object : WebSocketListener() {
            override fun onMessage(ws: WebSocket, text: String) {
                try {
                    val msg = JSONObject(text)
                    val ev = msg.optString("event")
                    if (ev == "pusher:connection_established") {
                        pusherConnected = true
                        updateLiveStatus("Pusher Live ✅ (Ready for Calls & SMS)")
                        val sub = JSONObject().apply {
                            put("event", "pusher:subscribe")
                            put("data", JSONObject().apply { put("channel", channel) })
                        }
                        ws.send(sub.toString())
                    } else if (ev == "dial-call") {
                        val rawData = msg.optString("data")
                        val payload = JSONObject(rawData)
                        triggerDial(
                            payload.optString("callId"),
                            payload.optString("phone"),
                            payload.optInt("simSlot", 0),
                            payload.optBoolean("speakerOn", false)
                        )
                    } else if (ev == "send-sms") {
                        val rawData = msg.optString("data")
                        val payload = JSONObject(rawData)
                        triggerSendSms(
                            payload.optString("smsId"),
                            payload.optString("phone"),
                            payload.optString("message"),
                            payload.optInt("simSlot", 0)
                        )
                    } else if (ev == "call-control") {
                        val rawData = msg.optString("data")
                        val payload = JSONObject(rawData)
                        handleCallControl(payload.optString("action", "end"))
                    }
                } catch (_: Exception) {}
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                pusherConnected = false
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                pusherConnected = false
                if (isRunning) {
                    mainHandler.postDelayed({ executor.execute { bootstrapAndConnect() } }, 10_000L)
                }
            }
        })
    }

    @SuppressLint("MissingPermission")
    @Suppress("DEPRECATION")
    private fun handleCallControl(action: String) {
        mainHandler.post {
            try {
                if (action == "speaker_on" || action == "speaker_off") {
                    val enable = action == "speaker_on"
                    val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return@post
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        if (enable) {
                            val speaker = am.availableCommunicationDevices.firstOrNull {
                                it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                            }
                            if (speaker != null) {
                                am.setCommunicationDevice(speaker)
                            }
                        } else {
                            am.clearCommunicationDevice()
                        }
                    }
                    am.isSpeakerphoneOn = enable
                    updateLiveStatus(if (enable) "Loud Speaker ON 🔊" else "Loud Speaker OFF")
                    return@post
                }

                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@post
                if (ContextCompat.checkSelfPermission(
                        this,
                        Manifest.permission.ANSWER_PHONE_CALLS
                    ) != PackageManager.PERMISSION_GRANTED
                ) {
                    updateLiveStatus("Grant Phone permission to Answer/End calls")
                    return@post
                }
                val telecom = getSystemService(Context.TELECOM_SERVICE) as? TelecomManager ?: return@post
                if (action == "answer") {
                    telecom.acceptRingingCall()
                    updateLiveStatus("Call answered from browser ✅")
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    telecom.endCall()
                    updateLiveStatus("Call ended from browser ✅")
                }
            } catch (e: Exception) {
                updateLiveStatus("Call control error: ${e.message}")
            }
        }
    }

    @SuppressLint("MissingPermission")
    @Synchronized
    private fun triggerDial(callId: String, phone: String, simSlot: Int = 0, speakerOn: Boolean = false) {
        val cleanPhone = phone.replace(Regex("[^0-9+]"), "")
        if (cleanPhone.length < 7) return
        if (callId.isNotEmpty() && callId == lastDialedCallId) return

        lastDialedCallId = callId
        lastDialedPhone = cleanPhone
        lastDialedAtMs = System.currentTimeMillis()
        lastDialedSimSlot = simSlot
        activeDirection = "outbound"
        activePhone = cleanPhone

        publishLiveCallEvent("ringing", "outbound", cleanPhone, simSlot, 0)
        updateLiveStatus("Dialing $cleanPhone...")

        mainHandler.post {
            try {
                val hasCallPerm = ContextCompat.checkSelfPermission(
                    this,
                    Manifest.permission.CALL_PHONE
                ) == PackageManager.PERMISSION_GRANTED

                val uri = Uri.fromParts("tel", cleanPhone, null)
                val handle = resolvePhoneAccountHandle(simSlot)

                // Preferred on Android 10-15: TelecomManager.placeCall works reliably from background Service
                if (hasCallPerm && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    val telecom = getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
                    if (telecom != null) {
                        val extras = Bundle().apply {
                            if (handle != null) {
                                putParcelable(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE, handle)
                            }
                            if (speakerOn) {
                                putBoolean(TelecomManager.EXTRA_START_CALL_WITH_SPEAKERPHONE, true)
                            }
                        }
                        telecom.placeCall(uri, extras)
                        return@post
                    }
                }

                // Fallback: standard ACTION_CALL / ACTION_DIAL intent
                val intent = Intent(if (hasCallPerm) Intent.ACTION_CALL else Intent.ACTION_DIAL).apply {
                    data = uri
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    if (handle != null) {
                        putExtra(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE, handle)
                    }
                    if (simSlot > 0) {
                        val slotIdx = simSlot - 1
                        putExtra("com.android.phone.extra.slot", slotIdx)
                        putExtra("simSlot", slotIdx)
                        putExtra("slot", slotIdx)
                    }
                }
                startActivity(intent)
            } catch (e: Exception) {
                updateLiveStatus("Dial error: ${e.message}")
            }
        }
    }

    @Synchronized
    private fun triggerSendSms(smsId: String, phone: String, message: String, simSlot: Int = 0) {
        val cleanPhone = phone.replace(Regex("[^0-9+]"), "")
        if (cleanPhone.length < 3 || message.isBlank()) return
        if (smsId.isNotEmpty() && smsId == lastSentSmsId) return
        lastSentSmsId = smsId

        executor.execute {
            var status = "sent"
            var errMsg = ""
            try {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
                    throw SecurityException("SEND_SMS permission not granted")
                }
                val subId = resolveSubscriptionId(simSlot)
                @Suppress("DEPRECATION")
                val smsManager: SmsManager = if (subId != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        getSystemService(SmsManager::class.java).createForSubscriptionId(subId)
                    } else {
                        SmsManager.getSmsManagerForSubscriptionId(subId)
                    }
                } else {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        getSystemService(SmsManager::class.java)
                    } else {
                        SmsManager.getDefault()
                    }
                }
                val parts = smsManager.divideMessage(message)
                if (parts.size > 1) {
                    smsManager.sendMultipartTextMessage(cleanPhone, null, parts, null, null)
                } else {
                    smsManager.sendTextMessage(cleanPhone, null, message, null, null)
                }
                updateLiveStatus("SMS sent to $cleanPhone ✅")
            } catch (e: Exception) {
                status = "failed"
                errMsg = e.message ?: "SMS send failed"
                updateLiveStatus("SMS failed: $errMsg")
            }

            if (smsId.isNotEmpty() && serverUrl.isNotEmpty() && deviceToken.isNotEmpty()) {
                try {
                    val payload = JSONObject().apply {
                        put("smsId", smsId)
                        put("status", status)
                        if (errMsg.isNotEmpty()) put("error", errMsg)
                    }
                    val req = Request.Builder()
                        .url("$serverUrl/api/sms/sync")
                        .addHeader("x-device-token", deviceToken)
                        .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
                        .build()
                    client.newCall(req).execute().close()
                } catch (_: Exception) {}
            }
        }
    }

    private fun syncLatestCallFromDevice() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) {
            return
        }
        executor.execute {
            try {
                val projection = arrayOf(
                    CallLog.Calls.NUMBER,
                    CallLog.Calls.TYPE,
                    CallLog.Calls.DURATION,
                    CallLog.Calls.DATE
                )
                contentResolver.query(
                    CallLog.Calls.CONTENT_URI,
                    projection,
                    null,
                    null,
                    "${CallLog.Calls.DATE} DESC"
                )?.use { cursor ->
                    if (!cursor.moveToFirst()) return@use
                    val number = cursor.getString(0) ?: ""
                    val type = cursor.getInt(1)
                    val duration = cursor.getLong(2)
                    val dateMs = cursor.getLong(3)

                    // Only sync calls that occurred within the last 10 minutes
                    if (System.currentTimeMillis() - dateMs > 10 * 60_000L) return@use

                    val status = when {
                        duration > 0 -> "answered"
                        type == CallLog.Calls.MISSED_TYPE -> "missed"
                        type == CallLog.Calls.REJECTED_TYPE -> "rejected"
                        else -> "no_answer"
                    }
                    val direction = if (type == CallLog.Calls.INCOMING_TYPE || type == CallLog.Calls.MISSED_TYPE || type == CallLog.Calls.REJECTED_TYPE) "inbound" else "outbound"

                    val cleanNum = number.replace(Regex("[^0-9]"), "")
                    val lastDialClean = (lastDialedPhone ?: "").replace(Regex("[^0-9]"), "")
                    val matchesTriggered = lastDialedCallId != null &&
                        (System.currentTimeMillis() - lastDialedAtMs < 15 * 60_000L) &&
                        cleanNum.takeLast(10) == lastDialClean.takeLast(10)

                    val bodyJson = JSONObject().apply {
                        if (matchesTriggered) put("callId", lastDialedCallId)
                        put("customerPhone", number)
                        put("status", status)
                        put("direction", direction)
                        put("durationSeconds", duration)
                        if (simNumber.isNotEmpty()) put("simNumber", simNumber)
                        put("startedAt", dateMs)
                        put("endedAt", dateMs + duration * 1000L)
                    }

                    val req = Request.Builder()
                        .url("$serverUrl/api/calls/sync")
                        .addHeader("x-device-token", deviceToken)
                        .post(bodyJson.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
                        .build()

                    client.newCall(req).execute().close()
                    if (matchesTriggered) {
                        lastDialedCallId = null
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                CHANNEL_ID,
                "Janopriyo Call Companion",
                NotificationManager.IMPORTANCE_LOW
            )
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(ch)
        }
    }

    private fun buildNotification(text: String): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Janopriyo Call Companion")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.sym_action_call)
            .setOngoing(true)
            .build()
    }
}
