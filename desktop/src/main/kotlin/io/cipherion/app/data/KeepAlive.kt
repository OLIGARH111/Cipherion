package io.cipherion.app.data

import android.content.Context

/** «Получать сообщения в фоне»: при закрытии окна Cipherion остаётся в трее и показывает уведомления. */
object KeepAliveService {
    fun enabled(context: Context) = context.getSharedPreferences("ui", Context.MODE_PRIVATE).getBoolean("keep-alive", true)
    fun set(context: Context, on: Boolean) { context.getSharedPreferences("ui", Context.MODE_PRIVATE).edit().putBoolean("keep-alive", on).apply() }
}
