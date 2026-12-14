package io.cipherion.app.data

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import io.cipherion.app.MainActivity
import io.cipherion.app.R

/** Пока идёт звонок, приложение держит микрофон (и камеру) и в фоне — как требует Android 10+. */
class CallService : Service() {
    companion object {
        private const val CHANNEL = "calls-ongoing"
        const val INCOMING_CHANNEL = "calls-incoming"
        private const val ID = 7001

        fun start(context: Context, title: String, video: Boolean, screen: Boolean = false) {
            val i = Intent(context, CallService::class.java).putExtra("title", title).putExtra("video", video).putExtra("screen", screen)
            runCatching { ContextCompat.startForegroundService(context, i) }
        }
        fun stop(context: Context) { runCatching { context.stopService(Intent(context, CallService::class.java)) } }

        fun channels(context: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val nm = context.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Текущий звонок", NotificationManager.IMPORTANCE_LOW))
            nm.createNotificationChannel(NotificationChannel(INCOMING_CHANNEL, "Входящие звонки", NotificationManager.IMPORTANCE_HIGH))
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        channels(this)
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
        val n: Notification = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(intent?.getStringExtra("title") ?: "Cipherion")
            .setContentText("Идёт звонок — нажмите, чтобы вернуться")
            .setOngoing(true).setContentIntent(open)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .build()
        val video = intent?.getBooleanExtra("video", false) == true
        val screen = intent?.getBooleanExtra("screen", false) == true
        val type = if (Build.VERSION.SDK_INT >= 30) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or (if (video) ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA else 0) or
            (if (screen) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0) else 0
        runCatching { ServiceCompat.startForeground(this, ID, n, type) }.onFailure { stopSelf() }
        return START_NOT_STICKY
    }
}
