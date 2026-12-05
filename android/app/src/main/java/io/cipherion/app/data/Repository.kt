package io.cipherion.app.data

import android.content.Context
import io.cipherion.app.crypto.E2E
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

class Repository(private val context: Context) {
    val api = Api(context)
    private val keys = DeviceKeys(context)
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val cacheDir = File(context.filesDir, "cache").apply { mkdirs() }

    sealed interface Auth { data object Unknown : Auth; data object SignedOut : Auth; data class SignedIn(val me: User) : Auth }

    private val _auth = MutableStateFlow<Auth>(Auth.Unknown)
    val auth: StateFlow<Auth> = _auth.asStateFlow()
    private val _chats = MutableStateFlow<List<Chat>>(emptyList())
    val chats: StateFlow<List<Chat>> = _chats.asStateFlow()
    private val _messages = MutableStateFlow<Map<String, List<Message>>>(emptyMap())
    val messages: StateFlow<Map<String, List<Message>>> = _messages.asStateFlow()
    private val _typing = MutableStateFlow<Map<String, Pair<String, Long>>>(emptyMap())
    val typing: StateFlow<Map<String, Pair<String, Long>>> = _typing.asStateFlow()
    private val _hasOlder = MutableStateFlow<Map<String, Boolean>>(emptyMap())
    val hasOlder: StateFlow<Map<String, Boolean>> = _hasOlder.asStateFlow()
    private val _stories = MutableStateFlow<List<Story>>(emptyList())
    val stories: StateFlow<List<Story>> = _stories.asStateFlow()
    private val _storyEvent = MutableStateFlow<StoryEvent?>(null)
    val storyEvent: StateFlow<StoryEvent?> = _storyEvent.asStateFlow()

    /** Чат, открытый на экране (для уведомлений и отметок о прочтении). */
    @Volatile var visibleChat: String? = null
    @Volatile var foreground = false
    var onIncoming: ((Chat?, Message) -> Unit)? = null

    val events = Events(api, scope, ::onEvent, ::onReady)
    val me: User? get() = (auth.value as? Auth.SignedIn)?.me
    private var device: DeviceKeys.Device? = null
    private val deviceLock = Mutex()
    private val senderKeys = ConcurrentHashMap<String, JSONObject>()
    private val chatKeyCache = ConcurrentHashMap<String, Pair<Long, JSONObject>>()

    // ---------- запуск и вход ----------

    fun start() {
        scope.launch {
            val cachedMe = runCatching { User.parse(JSONObject(File(cacheDir, "me.json").readText())) }.getOrNull()
            if (cachedMe != null && api.cookies.hasSession()) {
                // Мгновенный запуск: сначала то, что сохранено на телефоне, потом сеть.
                _auth.value = Auth.SignedIn(cachedMe)
                loadCachedChats(cachedMe.id)
                afterSignIn()
            } else if (api.cookies.hasSession()) {
                runCatching { refreshMe() }.onFailure { if ((it as? ApiException)?.status == 401) signedOut() else _auth.value = Auth.SignedOut }
                if (auth.value is Auth.SignedIn) afterSignIn()
            } else _auth.value = Auth.SignedOut
        }
    }

    private suspend fun refreshMe() {
        val r = api.obj("/me")
        val user = User.parse(r.getJSONObject("user"))!!
        File(cacheDir, "me.json").writeText(r.getJSONObject("user").toString())
        _auth.value = Auth.SignedIn(user)
    }

    /** Вход по username и паролю. Если нужен код 2FA, бросает ApiException с need = "secondFactor". */
    suspend fun signIn(username: String, password: String, code: String?) {
        val body = JSONObject().put("username", username.trim().lowercase()).put("password", password)
        if (!code.isNullOrBlank()) body.put("code", code.trim())
        val r = api.obj("/auth", "POST", body)
        val user = User.parse(r.getJSONObject("user"))!!
        File(cacheDir, "me.json").writeText(r.getJSONObject("user").toString())
        _auth.value = Auth.SignedIn(user)
        afterSignIn()
    }

    private fun afterSignIn() {
        scope.launch { runCatching { refreshMe() }.onFailure { if ((it as? ApiException)?.status == 401) signedOut() } }
        scope.launch { runCatching { ensureDevice() } }
        scope.launch { runCatching { refreshChats() } }
        events.start()
    }

    suspend fun signOut() {
        runCatching { api.call("/logout", "POST") }
        signedOut()
    }

    private fun signedOut() {
        events.stop(); api.cookies.clear()
        cacheDir.listFiles()?.forEach { it.deleteRecursively() }
        _chats.value = emptyList(); _messages.value = emptyMap(); device = null
        _auth.value = Auth.SignedOut
    }

    private suspend fun ensureDevice(): DeviceKeys.Device? {
        val user = me?.id ?: return null
        device?.takeIf { it.user == user && it.id != null }?.let { return it }
        return deviceLock.withLock {
            device?.takeIf { it.user == user && it.id != null }?.let { return@withLock it }
            val local = withContext(Dispatchers.IO) { keys.load(user) }
            // Сервер привязывает ключ к текущему сеансу при каждом запуске, как браузер.
            val id = api.obj("/e2e/devices", "POST", JSONObject().put("ecdh", local.ecdhRaw).put("ecdsa", local.ecdsaRaw)).getString("id")
            (if (local.id != id) keys.withId(local, id) else local).also { device = it }
        }
    }

    // ---------- события ----------

    private suspend fun onReady() {
        // После переподключения — догрузить то, что пришло, пока связи не было.
        runCatching { refreshChats() }
        runCatching { loadStories() }
        visibleChat?.let { runCatching { loadMessages(it) } }
    }

    private suspend fun onEvent(name: String, data: JSONObject) {
        when (name) {
            "session-ended" -> signedOut()
            "message" -> {
                val chatId = data.optString("chat")
                val raw = data.optJSONObject("message")
                if (raw != null) {
                    val m = reveal(raw)
                    val existed = _messages.value[chatId]?.any { it.id == m.id || (m.clientId != null && it.clientId == m.clientId) } == true
                    upsert(chatId, listOf(m))
                    refreshChat(chatId)
                    if (!existed && !m.deleted && m.userId != me?.id) {
                        if (visibleChat == chatId && foreground) markRead(chatId, m.id)
                        else onIncoming?.invoke(_chats.value.firstOrNull { it.id == chatId }, m)
                    }
                } else if (data.has("id")) {
                    runCatching { loadMessages(chatId) }
                    refreshChat(chatId)
                }
                _typing.update { it - chatId }
            }
            "receipt" -> refreshChat(data.optString("chat"))
            "typing" -> {
                val chat = data.optString("chat")
                if (data.optString("user") != me?.id) _typing.update { it + (chat to (data.optString("name") to System.currentTimeMillis())) }
            }
            "refresh", "chat-cleared", "draft" -> data.optString("chat").ifBlank { null }?.let { refreshChat(it) } ?: refreshChats()
            "chat-deleted" -> { val id = data.optString("chat"); _chats.update { list -> list.filterNot { it.id == id } }; saveChats() }
            "profile-updated", "settings" -> runCatching { refreshMe() }
            "stories" -> runCatching { loadStories() }
        }
    }

    // ---------- истории ----------

    suspend fun loadStories() {
        val a = api.arr("/api/stories")
        _stories.value = (0 until a.length()).mapNotNull { a.optJSONObject(it)?.let(Story::parse) }
        _storyEvent.value = runCatching { (api.call("/api/stories/event") as? JSONObject)?.let { StoryEvent(it.optString("title"), it.optString("emoji", "✨"), it.optString("text")) } }.getOrNull()
    }

    suspend fun viewStory(s: Story) {
        if (s.own || s.viewed) return
        runCatching { api.call("/api/stories/" + enc(s.id) + "/view", "POST", JSONObject()) }
        _stories.update { list -> list.map { if (it.id == s.id) it.copy(viewed = true) else it } }
    }

    // ---------- чаты ----------

    private fun loadCachedChats(me: String) {
        runCatching {
            val a = JSONArray(File(cacheDir, "chats.json").readText())
            _chats.value = (0 until a.length()).map { Chat.parse(a.getJSONObject(it), me) }
        }
    }

    private val rawChats = ConcurrentHashMap<String, JSONObject>()

    suspend fun refreshChats() {
        val user = me?.id ?: return
        val a = api.arr("/chats")
        val list = (0 until a.length()).map { a.getJSONObject(it) }
        rawChats.clear()
        for (o in list) { o.optJSONObject("last")?.let { o.put("last", revealRaw(it)) }; rawChats[o.optString("id")] = o }
        _chats.value = list.map { Chat.parse(it, user) }.sortedByDescending { it.sortTime }
        saveChats()
    }

    private fun refreshChat(chatId: String) {
        if (chatId.isBlank()) return
        scope.launch {
            runCatching {
                val user = me?.id ?: return@launch
                val a = api.arr("/chats?chat=" + java.net.URLEncoder.encode(chatId, "UTF-8"))
                if (a.length() == 0) { _chats.update { l -> l.filterNot { it.id == chatId } }; rawChats.remove(chatId) }
                else {
                    val o = a.getJSONObject(0); o.optJSONObject("last")?.let { o.put("last", revealRaw(it)) }; rawChats[chatId] = o
                    val c = Chat.parse(o, user)
                    _chats.update { l -> (l.filterNot { it.id == chatId } + c).sortedByDescending { it.sortTime } }
                }
                saveChats()
            }
        }
    }

    private fun saveChats() {
        scope.launch(Dispatchers.IO) {
            runCatching {
                val order = _chats.value.map { it.id }
                File(cacheDir, "chats.json").writeText(JSONArray(order.mapNotNull { rawChats[it] }).toString())
            }
        }
    }

    suspend fun openDirect(userId: String): Chat? {
        val user = me?.id ?: return null
        val o = api.obj("/chats", "POST", JSONObject().put("kind", "direct").put("users", JSONArray().put(userId)))
        rawChats[o.optString("id")] = o
        val c = Chat.parse(o, user)
        _chats.update { l -> (l.filterNot { it.id == c.id } + c).sortedByDescending { it.sortTime } }
        return c
    }

    suspend fun searchUsers(q: String): List<User> {
        val a = api.arr("/users?q=" + java.net.URLEncoder.encode(q, "UTF-8"))
        return (0 until a.length()).mapNotNull { User.parse(a.optJSONObject(it)) }
    }

    // ---------- сообщения ----------

    private fun msgFile(chat: String) = File(cacheDir, "m-" + sha(chat) + ".json")

    fun loadCachedMessages(chat: String) {
        if (_messages.value.containsKey(chat)) return
        runCatching {
            val a = JSONArray(msgFile(chat).readText())
            val list = (0 until a.length()).map { Message.parse(a.getJSONObject(it)) }
            _messages.update { it + (chat to list) }
        }
    }

    private fun saveMessages(chat: String) {
        scope.launch(Dispatchers.IO) {
            runCatching {
                val list = _messages.value[chat].orEmpty().filter { it.state == SendState.SENT }.takeLast(100)
                msgFile(chat).writeText(JSONArray(list.mapNotNull { it.raw }).toString())
            }
        }
    }

    suspend fun loadMessages(chat: String) {
        val a = api.arr("/chats/${enc(chat)}/messages")
        val list = (0 until a.length()).map { reveal(a.getJSONObject(it)) }
        _messages.update { all ->
            val pending = all[chat].orEmpty().filter { it.state != SendState.SENT && list.none { m -> m.clientId == it.clientId } }
            all + (chat to (list + pending))
        }
        _hasOlder.update { it + (chat to (list.size >= 60)) }
        saveMessages(chat)
    }

    suspend fun loadOlder(chat: String) {
        val first = _messages.value[chat]?.firstOrNull { it.state == SendState.SENT } ?: return
        val a = api.arr("/chats/${enc(chat)}/messages?before=${first.created}&beforeId=${enc(first.id)}")
        val list = (0 until a.length()).map { reveal(a.getJSONObject(it)) }
        _messages.update { all -> all + (chat to (list + all[chat].orEmpty()).distinctBy { it.id }) }
        _hasOlder.update { it + (chat to (list.size >= 60)) }
    }

    private fun upsert(chat: String, items: List<Message>) {
        _messages.update { all ->
            val current = all[chat] ?: return@update all
            var list = current
            for (m in items) {
                val i = list.indexOfFirst { it.id == m.id || (m.clientId != null && it.clientId == m.clientId) }
                list = if (i >= 0) list.toMutableList().also { it[i] = m } else (list + m)
            }
            all + (chat to list.sortedWith(compareBy<Message>({ it.state != SendState.SENT }, { it.created })))
        }
        saveMessages(chat)
    }

    suspend fun markRead(chat: String, messageId: String? = null) {
        runCatching { api.call("/chats/${enc(chat)}/read", "POST", JSONObject().apply { messageId?.let { put("message", it) } }) }
        _chats.update { l -> l.map { if (it.id == chat) it.copy(unread = 0, mentions = 0) else it } }
    }

    private var lastTyping = 0L
    fun typing(chat: String) {
        val now = System.currentTimeMillis(); if (now - lastTyping < 4000) return; lastTyping = now
        scope.launch { runCatching { api.call("/chats/${enc(chat)}/typing", "POST") } }
    }

    fun send(chat: String, text: String, replyTo: String? = null) {
        val user = me ?: return
        val clientId = randomId()
        val pending = Message(id = "local-$clientId", chatId = chat, userId = user.id, author = user, kind = "text", body = text,
            created = System.currentTimeMillis(), replyTo = replyTo, clientId = clientId, state = SendState.PENDING)
        _messages.update { it + (chat to (it[chat].orEmpty() + pending)) }
        scope.launch { deliver(chat, pending) }
    }

    fun retry(m: Message) {
        _messages.update { all -> all + (m.chatId to all[m.chatId].orEmpty().map { if (it.clientId == m.clientId) it.copy(state = SendState.PENDING) else it }) }
        scope.launch { deliver(m.chatId, m) }
    }

    private suspend fun deliver(chat: String, m: Message) {
        try {
            val body = JSONObject().put("kind", "text").put("clientMessageId", m.clientId)
            m.replyTo?.let { body.put("reply", it) }
            val envelope = runCatching { sealFor(chat, JSONObject().put("b", m.body).put("t", System.currentTimeMillis())) }.getOrNull()
            if (envelope != null) body.put("e2e", envelope.toJson()) else body.put("body", m.body)
            val r = api.obj("/chats/${enc(chat)}/messages", "POST", body)
            if (envelope != null) { r.put("body", m.body); r.put("_enc", true); r.remove("e2e") }
            upsert(chat, listOf(Message.parse(r)))
            refreshChat(chat)
        } catch (e: Exception) {
            _messages.update { all -> all + (chat to all[chat].orEmpty().map { if (it.clientId == m.clientId) it.copy(state = SendState.FAILED) else it }) }
        }
    }

    suspend fun edit(m: Message, text: String) {
        val body = JSONObject()
        val envelope = if (m.encrypted) sealFor(m.chatId, JSONObject().put("b", text).put("t", System.currentTimeMillis())) else null
        if (envelope != null) body.put("e2e", envelope.toJson()) else body.put("body", text)
        api.call("/messages/${enc(m.id)}", "PATCH", body)
        upsert(m.chatId, listOf(m.copy(body = text, edited = System.currentTimeMillis(), raw = m.raw?.put("body", text)?.put("edited", System.currentTimeMillis()))))
    }

    suspend fun delete(m: Message) {
        if (m.state != SendState.SENT) { _messages.update { all -> all + (m.chatId to all[m.chatId].orEmpty().filterNot { it.clientId == m.clientId }) }; return }
        api.call("/messages/${enc(m.id)}", "DELETE")
        upsert(m.chatId, listOf(m.copy(deleted = true, body = "", raw = m.raw?.put("deleted", true)?.put("body", ""))))
    }

    suspend fun react(m: Message, emoji: String) {
        api.call("/reactions", "POST", JSONObject().put("message", m.id).put("emoji", if (m.myReaction == emoji) "" else emoji))
    }

    // ---------- шифрование ----------

    /** Те же правила, что у seal() в веб-клиенте: если кто-то из участников без ключей, шифрование не применяется. */
    private suspend fun sealFor(chat: String, content: JSONObject): E2E.Envelope? {
        val dev = ensureDevice() ?: return null
        val hit = chatKeyCache[chat]
        val k = if (hit != null && hit.first > System.currentTimeMillis() - 15_000) hit.second
            else api.obj("/e2e/keys?chat=" + enc(chat)).also { chatKeyCache[chat] = System.currentTimeMillis() to it }
        if (!k.optBoolean("enabled")) return null
        val devices = k.optJSONArray("devices") ?: JSONArray()
        val targets = (0 until devices.length()).map { devices.getJSONObject(it) }.map { E2E.Target(it.getString("id"), it.getString("user"), it.getString("ecdh")) }.toMutableList()
        if (targets.none { it.id == dev.id }) targets += E2E.Target(dev.id!!, dev.user, dev.ecdhRaw)
        val users = k.optJSONArray("users") ?: JSONArray()
        for (i in 0 until users.length()) if (targets.none { it.user == users.getString(i) }) return null
        return withContext(Dispatchers.Default) { E2E.seal(chat, dev.id!!, dev.ecdsa, targets, content) }
    }

    private val opened = ConcurrentHashMap<String, JSONObject>()

    private suspend fun revealRaw(o: JSONObject): JSONObject {
        val e2e = o.opt("e2e") as? String ?: return o
        if (o.optBoolean("deleted")) return o
        val cacheKey = o.optString("id") + ":" + sha(e2e)
        opened[cacheKey]?.let { return it }
        val out = JSONObject(o.toString()); out.remove("e2e"); out.put("_enc", true)
        try {
            val dev = ensureDevice()
            val env = E2E.Envelope.parse(e2e)
            val sender = senderKeys[env.from] ?: api.obj("/e2e/devices/" + enc(env.from)).also { senderKeys[env.from] = it }
            if (sender.optString("user") != o.optString("user_id")) throw SecurityException("foreign device")
            val result = withContext(Dispatchers.Default) { E2E.open(o.optString("chat_id"), env, sender.getString("ecdsa"), dev?.id, dev?.ecdh) }
            if (result == null) {
                out.put("body", "🔒 Сообщение зашифровано для другого устройства"); out.put("_locked", true)
                return out
            }
            out.put("body", result.content.optString("b"))
            result.content.optString("q").ifBlank { null }?.let { out.put("quote", it) }
            opened[cacheKey] = out
        } catch (e: Exception) {
            out.put("body", "⚠️ Не удалось расшифровать или проверить сообщение"); out.put("_locked", true)
        }
        return out
    }

    private suspend fun reveal(o: JSONObject): Message = Message.parse(revealRaw(o))

    /** Только для тестов интерфейса: показать заданные данные без сервера. */
    @androidx.annotation.VisibleForTesting
    fun preview(me: User, chats: List<Chat>, messages: Map<String, List<Message>>, stories: List<Story> = emptyList(), event: StoryEvent? = null) {
        _auth.value = Auth.SignedIn(me); _chats.value = chats; _messages.value = messages; _stories.value = stories; _storyEvent.value = event
    }

    // ---------- утилиты ----------

    private fun enc(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
    private fun sha(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }.take(24)
    private fun randomId(): String {
        val chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-"
        val r = java.security.SecureRandom(); return (1..24).map { chars[r.nextInt(chars.length)] }.joinToString("")
    }
}
