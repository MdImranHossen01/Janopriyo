package com.janopriyo.callcompanion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class ServiceRestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val prefs = context.getSharedPreferences("jn_call_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("is_enabled", false)) return
        val url = prefs.getString("server_url", "")?.trim() ?: ""
        val tok = prefs.getString("device_token", "")?.trim() ?: ""
        if (url.isEmpty() || tok.isEmpty()) return

        try {
            val svc = Intent(context, CallBridgeService::class.java)
            ContextCompat.startForegroundService(context, svc)
        } catch (_: Exception) {}
    }
}
