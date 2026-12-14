package io.cipherion.app.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.Call
import okhttp3.Request
import org.json.JSONObject

/**
 * Поток событий сервера (SSE /api/events). Переподключается сам с нарастающей паузой;
 * после переподключения репозиторий догружает пропущенное.
 */
class Events(private val api: Api, private val scope: CoroutineScope, private val onEvent: suspend (String, JSONObject) -> Unit, private val onReady: suspend (JSONObject) -> Unit) {
    enum class State { OFFLINE, CONNECTING, ONLINE }
    val state = MutableStateFlow(State.OFFLINE)
    private var job: Job? = null
    @Volatile private var call: Call? = null
    @Volatile private var wake = false

    fun start() {
        if (job?.isActive == true) return
        job = scope.launch(Dispatchers.IO) {
            var backoff = 1000L
            while (isActive) {
                state.value = State.CONNECTING
                try {
                    val c = api.streamClient.newCall(Request.Builder().url(api.url("/events")).header("Accept", "text/event-stream").build())
                    call = c
                    c.execute().use { res ->
                        if (res.code == 401) { state.value = State.OFFLINE; onEvent("session-ended", JSONObject()); return@launch }
                        if (!res.isSuccessful) throw ApiException(res.code, "events ${res.code}")
                        val source = res.body!!.source()
                        var event = "message"; val data = StringBuilder()
                        while (isActive) {
                            val line = source.readUtf8Line() ?: break
                            when {
                                line.isEmpty() -> {
                                    if (data.isNotEmpty()) {
                                        val payload = runCatching { JSONObject(data.toString()) }.getOrDefault(JSONObject())
                                        if (event == "ready") { state.value = State.ONLINE; backoff = 1000L; onReady(payload) } else runCatching { onEvent(event, payload) }
                                    }
                                    event = "message"; data.setLength(0)
                                }
                                line.startsWith(":") -> Unit
                                line.startsWith("event:") -> event = line.substring(6).trim()
                                line.startsWith("data:") -> { if (data.isNotEmpty()) data.append('\n'); data.append(line.substring(5).trimStart()) }
                            }
                        }
                    }
                } catch (_: Exception) {
                }
                state.value = State.OFFLINE
                if (!isActive) break
                // Возврат из фона или появление сети будит переподключение сразу.
                var waited = 0L
                while (waited < backoff && !wake && isActive) { delay(250); waited += 250 }
                wake = false
                backoff = (backoff * 2).coerceAtMost(30_000L)
            }
        }
    }

    fun reconnectNow() { wake = true; if (state.value != State.ONLINE) return; }

    fun stop() { job?.cancel(); job = null; call?.cancel(); state.value = State.OFFLINE }
}
