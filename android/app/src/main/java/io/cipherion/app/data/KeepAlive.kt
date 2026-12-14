package io.cipherion.app.data

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import io.cipherion.app.CipherionApp
import io.cipherion.app.MainActivity
import io.cipherion.app.R

/**
 * Сообщения при закрытом приложении без Firebase: служба держит одно живое соединение (SSE) с сервером,
 * и новые сообщения приходят как обычные уведомления. Включается в «Уведомлениях»; стоит немного заряда.
 */
class KeepAliveService : Service() {
    companion object {
        private const val CHANNEL = "background"
        private const val ID = 7100
        private fun prefs(context: Context) = context.getSharedPreferences("keepalive", Context.MODE_PRIVATE)
        fun enabled(context: Context) = prefs(context).getBoolean("on", false)

        fun set(context: Context, on: Boolean) {
            prefs(context).edit().putBoolean("on", on).apply()
            if (on) start(context) else context.stopService(Intent(context, KeepAliveService::class.java))
        }

        fun start(context: Context) {
            if (!enabled(context)) return
            runCatching {
                val i = Intent(context, KeepAliveService::class.java)
                if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(i) else context.startService(i)
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Фоновое подключение", NotificationManager.IMPORTANCE_MIN).apply { description = "Нужно, чтобы сообщения приходили при закрытом приложении"; setShowBadge(false) })
        val open = PendingIntent.getActivity(this, 7101, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification).setColor(0xFF5FD6A4.toInt())
            .setContentTitle("Cipherion на связи").setContentText("Новые сообщения придут, даже если приложение закрыто")
            .setContentIntent(open).setOngoing(true).setPriority(NotificationCompat.PRIORITY_MIN).setCategory(NotificationCompat.CATEGORY_SERVICE).build()
        runCatching {
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING)
            else startForeground(ID, n)
        }.onFailure { stopSelf(); return START_NOT_STICKY }
        val repo = CipherionApp.repo
        if (repo.me != null) repo.events.start()
        return START_STICKY
    }
}

/** После перезагрузки телефона или обновления приложения — снова подключиться, если фоновый режим включён. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) KeepAliveService.start(context)
    }
}
