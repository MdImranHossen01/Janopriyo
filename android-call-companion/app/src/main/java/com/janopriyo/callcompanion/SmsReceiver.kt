package com.janopriyo.callcompanion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class SmsReceiver : BroadcastReceiver() {

    companion object {
        private val client = OkHttpClient.Builder()
            .connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(5, TimeUnit.SECONDS)
            .writeTimeout(5, TimeUnit.SECONDS)
            .build()
        private val executor = Executors.newSingleThreadExecutor()
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isNullOrEmpty()) return

        val prefs = context.getSharedPreferences("jn_call_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("is_enabled", false)) return
        val serverUrl = prefs.getString("server_url", "")?.trim()?.trimEnd('/') ?: ""
        val deviceToken = prefs.getString("device_token", "")?.trim() ?: ""
        if (serverUrl.isEmpty() || deviceToken.isEmpty()) return

        // Concatenate multi-part SMS by sender
        val grouped = LinkedHashMap<String, StringBuilder>()
        for (sms in messages) {
            val sender = sms.displayOriginatingAddress ?: sms.originatingAddress ?: "Unknown"
            val body = sms.messageBody ?: ""
            grouped.getOrPut(sender) { StringBuilder() }.append(body)
        }

        val pendingResult = goAsync()
        executor.execute {
            try {
                for ((sender, sb) in grouped) {
                    val text = sb.toString().trim()
                    if (text.isEmpty()) continue
                    val payload = JSONObject().apply {
                        put("sender", sender)
                        put("body", text)
                        put("receivedAt", System.currentTimeMillis())
                    }
                    val req = Request.Builder()
                        .url("$serverUrl/api/sms/incoming")
                        .addHeader("x-device-token", deviceToken)
                        .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
                        .build()
                    try {
                        client.newCall(req).execute().close()
                    } catch (_: Exception) {}
                }
            } finally {
                pendingResult.finish()
            }
        }
    }
}
