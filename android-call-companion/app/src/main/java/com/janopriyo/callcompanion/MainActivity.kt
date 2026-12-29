package com.janopriyo.callcompanion

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {

    private lateinit var urlInput: EditText
    private lateinit var tokenInput: EditText
    private lateinit var simInput: EditText
    private lateinit var statusText: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        title = "Janopriyo Call Companion"

        val prefs = getSharedPreferences("jn_call_prefs", Context.MODE_PRIVATE)
        val pad = (20 * resources.displayMetrics.density).toInt()

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
        }

        val intro = TextView(this).apply {
            text = "Pair this Android phone with your Janopriyo Admin Panel to dial customers from your SIM in 1 click and auto-sync call duration."
            textSize = 14f
        }
        layout.addView(intro)

        statusText = TextView(this).apply {
            text = if (CallBridgeService.isRunning) {
                "Status: RUNNING\nLive: ${CallBridgeService.lastDebugStatus}"
            } else {
                "Status: Stopped"
            }
            textSize = 14f
            setPadding(0, pad / 2, 0, pad / 2)
        }
        layout.addView(statusText)

        layout.addView(TextView(this).apply { text = "Server URL" })
        urlInput = EditText(this).apply {
            hint = "https://www.Janopriyo.com"
            setText(prefs.getString("server_url", "https://www.Janopriyo.com"))
            isSingleLine = true
        }
        layout.addView(urlInput)

        layout.addView(TextView(this).apply { text = "Admin Pairing Token" })
        tokenInput = EditText(this).apply {
            hint = "jp_call_..."
            setText(prefs.getString("device_token", ""))
            isSingleLine = true
        }
        layout.addView(tokenInput)

        layout.addView(TextView(this).apply { text = "Your SIM Number (Optional)" })
        simInput = EditText(this).apply {
            hint = "01919011101"
            setText(prefs.getString("sim_number", ""))
            isSingleLine = true
        }
        layout.addView(simInput)

        val permBtn = Button(this).apply {
            text = "1. Grant Call & SMS Permissions"
            setOnClickListener { requestAllPermissions() }
        }
        layout.addView(permBtn)

        val batteryBtn = Button(this).apply {
            text = "2. Allow 24/7 Background (No Sleep)"
            setOnClickListener { requestIgnoreBatteryOptimizations() }
        }
        layout.addView(batteryBtn)

        val startBtn = Button(this).apply {
            text = "3. Save & Start Companion"
            setOnClickListener {
                val url = urlInput.text.toString().trim().trimEnd('/')
                val tok = tokenInput.text.toString().trim()
                val sim = simInput.text.toString().trim()
                if (url.isEmpty() || tok.isEmpty()) {
                    Toast.makeText(this@MainActivity, "Enter Server URL and Pairing Token", Toast.LENGTH_SHORT).show()
                    return@setOnClickListener
                }
                prefs.edit()
                    .putString("server_url", url)
                    .putString("device_token", tok)
                    .putString("sim_number", sim)
                    .putBoolean("is_enabled", true)
                    .apply()

                if (!hasRequiredPermissions()) {
                    requestAllPermissions()
                    Toast.makeText(this@MainActivity, "Please grant permissions first, then tap Start again", Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }

                val svc = Intent(this@MainActivity, CallBridgeService::class.java)
                ContextCompat.startForegroundService(this@MainActivity, svc)
                statusText.text = "Status: RUNNING (Listening for calls)"
                Toast.makeText(this@MainActivity, "Call Companion started!", Toast.LENGTH_SHORT).show()
            }
        }
        layout.addView(startBtn)

        val stopBtn = Button(this).apply {
            text = "Stop Companion"
            setOnClickListener {
                prefs.edit().putBoolean("is_enabled", false).apply()
                stopService(Intent(this@MainActivity, CallBridgeService::class.java))
                statusText.text = "Status: Stopped"
                Toast.makeText(this@MainActivity, "Stopped", Toast.LENGTH_SHORT).show()
            }
        }
        layout.addView(stopBtn)

        val scroll = ScrollView(this).apply { addView(layout) }
        setContentView(scroll)
    }

    override fun onResume() {
        super.onResume()
        if (::statusText.isInitialized) {
            val bgOk = isIgnoringBatteryOptimizations()
            val bgStr = if (bgOk) "Background: Unrestricted ✅" else "Background: Tap Button 2 ⚠️"
            statusText.text = if (CallBridgeService.isRunning) {
                "Status: RUNNING\nLive: ${CallBridgeService.lastDebugStatus}\n$bgStr"
            } else {
                "Status: Stopped\n$bgStr"
            }
        }
    }

    private fun isIgnoringBatteryOptimizations(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return true
        return pm.isIgnoringBatteryOptimizations(packageName)
    }

    @SuppressLint("BatteryLife")
    private fun requestIgnoreBatteryOptimizations() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
        if (isIgnoringBatteryOptimizations()) {
            Toast.makeText(this, "24/7 Background already allowed!", Toast.LENGTH_SHORT).show()
            return
        }
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:$packageName")
            }
            startActivity(intent)
        } catch (_: Exception) {
            try {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (_: Exception) {}
        }
    }

    private fun requiredPermissions(): Array<String> {
        val list = mutableListOf(
            Manifest.permission.CALL_PHONE,
            Manifest.permission.READ_PHONE_STATE,
            Manifest.permission.READ_CALL_LOG,
            Manifest.permission.SEND_SMS,
            Manifest.permission.RECEIVE_SMS
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            list.add(Manifest.permission.ANSWER_PHONE_CALLS)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            list.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        return list.toTypedArray()
    }

    private fun hasRequiredPermissions(): Boolean {
        return requiredPermissions().all {
            ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun requestAllPermissions() {
        ActivityCompat.requestPermissions(this, requiredPermissions(), 1001)
    }
}
