package io.cipherion.app.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

/**
 * Звонки в версии для компьютера: история и идущие звонки видны, о входящем звонке приходит уведомление.
 * Сам разговор (WebRTC) пока ведётся с телефона или сайта — нативные звонки появятся в следующих версиях.
 */
object Calls {
    enum class Phase { INCOMING, OUTGOING, ACTIVE }
    data class Ui(val id: String, val chat: String, val title: String, val video: Boolean, val phase: Phase, val started: Long = 0)
    data class HistoryItem(val id: String, val chat: String, val title: String, val kind: String, val outgoing: Boolean, val video: Boolean, val status: String, val created: Long)

    const val UNAVAILABLE = "Звонки с компьютера появятся в следующем обновлении. Пока ответьте или позвоните с телефона или сайта."
    private val _ui = MutableStateFlow<Ui?>(null)
    val ui: StateFlow<Ui?> = _ui.asStateFlow()
    private lateinit var repo: Repository
    var onIncoming: ((JSONObject) -> Unit)? = null

    fun init(repository: Repository) { repo = repository }
    fun onCall(data: JSONObject) {
        val me = if (::repo.isInitialized) repo.me?.id else null
        if (data.optString("state") == "ringing" && data.optString("caller") != me && !data.optBoolean("room")) onIncoming?.invoke(data)
    }
    fun onSignal(data: JSONObject) {}
    fun reconnect() {}
    fun stop() { _ui.value = null }
    suspend fun start(chat: Chat, video: Boolean): Unit = throw IllegalStateException(UNAVAILABLE)
    suspend fun room(chat: Chat): Unit = throw IllegalStateException(UNAVAILABLE)
    suspend fun join(call: JSONObject): Unit = throw IllegalStateException(UNAVAILABLE)

    suspend fun history(): List<HistoryItem> {
        val me = repo.me?.id
        val a = repo.api.arr("/calls")
        return (0 until a.length()).map { a.getJSONObject(it) }.map {
            HistoryItem(it.optString("id"), it.optString("chat_id"), it.optString("title"), it.optString("kind"), it.optString("user_id") == me,
                it.optInt("video") == 1 || it.optBoolean("video"), it.optString("status"), it.optLong("created"))
        }
    }
    suspend fun active(): List<JSONObject> = repo.api.arr("/calls/active").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
}
