package io.cipherion.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Message

object Notifications {
    private const val CHANNEL = "messages"

    fun setup(context: Context) {
        if (Build.VERSION.SDK_INT >= 26) {
            val ch = NotificationChannel(CHANNEL, "Сообщения", NotificationManager.IMPORTANCE_HIGH).apply { description = "Новые сообщения в чатах"; enableVibration(true) }
            context.getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
        }
    }

    fun message(context: Context, chat: Chat?, m: Message) {
        if (chat?.muted == true && m.raw?.optBoolean("mentioned") != true) return
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val open = Intent(context, MainActivity::class.java).putExtra("chat", m.chatId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val pi = PendingIntent.getActivity(context, m.chatId.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val author = Person.Builder().setName(m.author?.name ?: "Cipherion").build()
        val style = NotificationCompat.MessagingStyle(Person.Builder().setName("Вы").build())
            .setConversationTitle(if (chat != null && chat.kind != "direct") chat.title else null)
            .setGroupConversation(chat != null && chat.kind != "direct")
            .addMessage(m.preview, m.created, author)
        val n = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFF5FD6A4.toInt())
            .setStyle(style)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(m.chatId.hashCode(), n) }
    }

    /** Входящий звонок, когда приложение свёрнуто: полноэкранное уведомление открывает экран звонка. */
    fun incomingCall(context: Context, id: String, title: String, video: Boolean) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        io.cipherion.app.data.CallService.channels(context)
        val open = Intent(context, MainActivity::class.java).putExtra("call", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val pi = PendingIntent.getActivity(context, 7002, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(context, io.cipherion.app.data.CallService.INCOMING_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFF5FD6A4.toInt())
            .setContentTitle(title)
            .setContentText(if (video) "Входящий видеозвонок" else "Входящий аудиозвонок")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setFullScreenIntent(pi, true)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setTimeoutAfter(45_000)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(7002, n) }
    }

    fun clearCall(context: Context) = NotificationManagerCompat.from(context).cancel(7002)

    fun clear(context: Context, chatId: String) = NotificationManagerCompat.from(context).cancel(chatId.hashCode())
}
