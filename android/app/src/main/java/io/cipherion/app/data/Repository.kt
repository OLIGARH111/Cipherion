package io.cipherion.app.data

import android.content.Context
import io.cipherion.app.crypto.E2E
import io.cipherion.app.crypto.History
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
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

class Repository(private val context: Context) {
    val api = Api(context)
    internal val keys = DeviceKeys(context)
    val media by lazy { Media(context, api) }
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
            runCatching { _settings.value = JSONObject(File(cacheDir, "settings.json").readText()) }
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

    /** Настройки аккаунта с сайта (закреплённые чаты, папки, тема…): PATCH /me заменяет их целиком. */
    private val _settings = MutableStateFlow(JSONObject())
    val settings: StateFlow<JSONObject> = _settings.asStateFlow()
    /** Ответ /api/me целиком: сезоны (halloween, newYear) и прочие флаги сервера. */
    val serverInfo = MutableStateFlow(JSONObject())
    @Volatile private var settingsLoaded = false
    /** Ночной режим как на сайте: тема «White» — светлая, все остальные — тёмные. */
    val dark: Boolean get() = !io.cipherion.app.ui.isLightTheme(_settings.value)
    val pins: List<String> get() = _settings.value.optJSONArray("pins")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()

    private suspend fun refreshMe() {
        val r = api.obj("/me")
        serverInfo.value = r
        r.optJSONObject("settings")?.let { _settings.value = it; settingsLoaded = true; runCatching { File(cacheDir, "settings.json").writeText(it.toString()) } }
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

    /** Вход по QR-коду или ключу доступа: сервер уже поставил cookie сеанса и вернул {user}. */
    internal fun signedInWith(r: JSONObject) {
        val user = User.parse(r.getJSONObject("user"))!!
        File(cacheDir, "me.json").writeText(r.getJSONObject("user").toString())
        _auth.value = Auth.SignedIn(user)
        afterSignIn()
    }

    // ---------- вход по QR-коду (public/passwordless.js → qrLoginDialog) ----------

    data class QrTicket(val secret: String, val code: String, val link: String, val expires: Long)

    /** Новый код для входа. Ключ для переноса истории не передаём: приложение хранит ключи своего устройства. */
    suspend fun qrLoginStart(): QrTicket {
        val r = api.obj("/qr-login", "POST", JSONObject())
        return QrTicket(r.getString("secret"), r.getString("code"), r.getString("link"), r.optLong("expires"))
    }

    /** pending / expired / approved (тогда вход уже выполнен). */
    suspend fun qrLoginStatus(secret: String): String {
        val r = api.obj("/qr-login/status", "POST", JSONObject().put("secret", secret))
        val state = r.optString("state")
        if (state == "approved") signedInWith(r)
        return state
    }

    /** Телефон, где вы уже вошли, подтверждает код нового устройства (approveDevice без переноса истории). */
    suspend fun qrLoginInfo(code: String): JSONObject = api.obj("/qr-login/info?code=" + enc(code))
    suspend fun qrLoginApprove(code: String) { api.call("/qr-login/approve", "POST", JSONObject().put("code", code)) }

    // ---------- ключи доступа (passkeys) ----------

    suspend fun passkeyLoginOptions(): JSONObject = api.obj("/passkeys/login/options", "POST", JSONObject())

    /** Ответ Credential Manager (authenticationResponseJson) → POST /passkeys/login. */
    suspend fun passkeyLogin(responseJson: String) {
        val o = JSONObject(responseJson)
        val r = o.getJSONObject("response")
        val body = JSONObject().put("id", o.getString("id")).put("clientDataJSON", r.getString("clientDataJSON"))
            .put("authenticatorData", r.getString("authenticatorData")).put("signature", r.getString("signature"))
            .put("userHandle", r.optString("userHandle").ifBlank { JSONObject.NULL })
        signedInWith(api.obj("/passkeys/login", "POST", body))
    }

    suspend fun passkeys(): JSONArray = api.call("/passkeys") as? JSONArray ?: JSONArray()
    suspend fun passkeyRegisterOptions(): JSONObject = api.obj("/passkeys/register/options", "POST", JSONObject())
    suspend fun passkeyRegister(responseJson: String, name: String) {
        val o = JSONObject(responseJson)
        val r = o.getJSONObject("response")
        api.call("/passkeys/register", "POST", JSONObject().put("id", o.getString("id")).put("clientDataJSON", r.getString("clientDataJSON"))
            .put("attestationObject", r.getString("attestationObject")).put("transports", r.optJSONArray("transports") ?: JSONArray()).put("name", name.take(60)))
    }
    suspend fun passkeyDelete(id: String) { api.call("/passkeys", "DELETE", JSONObject().put("id", id)) }

    private fun afterSignIn() {
        _adding.value = false; addingFrom = null
        scope.launch { runCatching { refreshMe() }.onFailure { if ((it as? ApiException)?.status == 401) signedOut() } }
        scope.launch { runCatching { ensureDevice() } }
        // Список чатов загрузит первое подключение к событиям (onReady); если оно не удалось — через 8 с.
        scope.launch { kotlinx.coroutines.delay(8_000); if (lastFullRefresh == 0L) runCatching { refreshChats() } }
        events.start()
    }

    suspend fun signOut() {
        runCatching { api.call("/logout", "POST") }
        // Если на телефоне есть другие аккаунты, переходим в первый из них, как сайт.
        val other = api.cookies.accountKeys().firstOrNull()
        if (other != null && api.cookies.useAccountKey(other)) { resetLocal(); runCatching { refreshMe() }.onSuccess { afterSignIn(); return }; }
        signedOut()
    }

    // ---------- несколько аккаунтов (accounts.js: cookie session_<id> на каждый) ----------

    private val _adding = MutableStateFlow(false)
    /** Идёт вход в ещё один аккаунт: экран входа с кнопкой «Отмена». */
    val adding: StateFlow<Boolean> = _adding.asStateFlow()
    private var addingFrom: String? = null

    private fun resetLocal() {
        events.stop()
        cacheDir.listFiles()?.forEach { it.deleteRecursively() }
        _chats.value = emptyList(); _messages.value = emptyMap(); _stories.value = emptyList(); device = null
        senderKeys.clear(); chatKeyCache.clear(); visibleChat = null; history = null; grantQueue.clear()
        _settings.value = JSONObject(); settingsLoaded = false
    }

    suspend fun accountsList(): JSONArray = api.call("/accounts") as? JSONArray ?: JSONArray()

    suspend fun switchAccount(user: String) {
        if (user == me?.id) return
        if (!api.cookies.useAccount(user)) error("Сеанс этого аккаунта завершён — войдите снова")
        resetLocal(); _auth.value = Auth.Unknown
        try { refreshMe() } catch (e: Exception) { me?.let { api.cookies.useAccount(it.id) }; throw e }
        afterSignIn()
    }

    fun beginAddAccount() {
        addingFrom = me?.id
        resetLocal(); api.cookies.detachCurrent()
        _adding.value = true; _auth.value = Auth.SignedOut
    }

    fun cancelAddAccount() {
        val from = addingFrom ?: return
        _adding.value = false
        scope.launch { runCatching { switchAccountFromSignedOut(from) }.onFailure { _auth.value = Auth.SignedOut } }
    }

    private suspend fun switchAccountFromSignedOut(user: String) {
        if (!api.cookies.useAccount(user)) error("Сеанс завершён")
        refreshMe(); afterSignIn()
    }

    private fun signedOut() {
        events.stop(); api.cookies.clear()
        cacheDir.listFiles()?.forEach { it.deleteRecursively() }
        _chats.value = emptyList(); _messages.value = emptyMap(); device = null
        _settings.value = JSONObject(); settingsLoaded = false
        _auth.value = Auth.SignedOut
    }

    internal suspend fun ensureDevice(): DeviceKeys.Device? {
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

    private suspend fun onReady(info: JSONObject) {
        // После переподключения догружаем только пропущенное (/api/sync с курсора), а не весь список
        // чатов с участниками. Полная перезагрузка — при первом подключении, если курсора нет
        // или пропущено слишком много, и не реже раза в 30 минут.
        val cursor = if (info.has("cursor")) info.optLong("cursor", -1) else -1
        val now = System.currentTimeMillis()
        val synced = cursor >= 0 && syncCursor >= 0 && now - lastFullRefresh < 30 * 60_000L && runCatching { syncSince(syncCursor) }.getOrDefault(false)
        if (!synced) {
            freshChats.clear()
            runCatching { refreshChats() }
            visibleChat?.let { runCatching { loadMessages(it) } }
        }
        if (cursor >= 0) syncCursor = cursor
        // Истории сами приходят событием «stories»; при переподключении — не чаще раза в 10 минут.
        if (now - lastStories > 10 * 60_000L) runCatching { loadStories() }
        Calls.reconnect()
    }

    // ---------- экономия трафика ----------

    /** Чаты, чьи сообщения в памяти актуальны: загружены в этом запуске и дальше обновляются событиями. */
    private val freshChats: MutableSet<String> = java.util.Collections.newSetFromMap(ConcurrentHashMap())
    @Volatile private var syncCursor = -1L
    @Volatile private var lastFullRefresh = 0L
    @Volatile private var lastStories = 0L
    private val refreshedAt = ConcurrentHashMap<String, Long>()
    private val refreshJobs = ConcurrentHashMap<String, kotlinx.coroutines.Job>()

    /** Пропущенные сообщения с курсора. false — если пропущено слишком много и нужна полная загрузка. */
    private suspend fun syncSince(after: Long): Boolean {
        var cur = after
        val touched = LinkedHashSet<String>()
        for (page in 0 until 3) {
            val r = api.obj("/sync?after=$cur")
            val events = r.optJSONArray("events") ?: JSONArray()
            for (i in 0 until events.length()) {
                val e = events.optJSONObject(i) ?: continue
                val chat = e.optString("chat_id").ifBlank { null } ?: continue
                val raw = e.optJSONObject("message") ?: continue
                touched += chat
                if (_messages.value.containsKey(chat)) runCatching { upsert(chat, listOf(reveal(JSONObject(raw.toString())))) }
            }
            cur = r.optLong("cursor", cur)
            if (!r.optBoolean("hasMore")) {
                // Строки затронутых чатов (последнее сообщение, счётчики) — по одной, без всего списка.
                if (touched.size > 12) return false
                touched.forEach { chat -> if (chat !in _messages.value) freshChats.remove(chat); refreshChat(chat) }
                return true
            }
        }
        return false
    }

    /** Обновить строку чата позже, собрав несколько поводов в один запрос (не чаще раза в [gap] мс на чат). */
    private fun refreshChatSoon(chatId: String, gap: Long = 15_000) {
        if (chatId.isBlank() || refreshJobs[chatId]?.isActive == true) return
        val since = System.currentTimeMillis() - (refreshedAt[chatId] ?: 0L)
        refreshJobs[chatId] = scope.launch {
            kotlinx.coroutines.delay(if (since >= gap) 1_500 else gap - since)
            refreshJobs.remove(chatId)
            refreshChat(chatId)
        }
    }

    /** Новое сообщение меняет строку чата прямо на телефоне — без запроса чата со всеми участниками. */
    private suspend fun touchChat(chatId: String, raw: JSONObject, fresh: Boolean) {
        val user = me?.id ?: return
        val row = rawChats[chatId] ?: run { refreshChat(chatId); return }
        val plain = runCatching { revealRaw(JSONObject(raw.toString())) }.getOrNull() ?: return
        val last = row.optJSONObject("last")
        if (last == null || last.optString("id") == plain.optString("id") || plain.optLong("created") >= last.optLong("created")) row.put("last", plain)
        if (fresh && plain.optString("user_id") != user && !plain.optBoolean("deleted") && !(visibleChat == chatId && foreground)) {
            row.put("unread", row.optInt("unread") + 1)
            if (plain.optBoolean("mentioned")) row.put("mentions", row.optInt("mentions") + 1)
        }
        replaceRow(chatId, row)
    }

    private fun replaceRow(chatId: String, row: JSONObject) {
        val user = me?.id ?: return
        val c = runCatching { Chat.parse(row, user) }.getOrNull() ?: return
        _chats.update { l -> (l.filterNot { it.id == chatId } + c).sortedByDescending { it.sortTime } }
        saveChats()
    }

    /** Отметка о прочтении меняет строку чата на месте, без запроса (раньше каждая перезагружала чат со всеми участниками). */
    private fun applyReceipt(d: JSONObject) {
        val chatId = d.optString("chat")
        val read = d.optLong("read")
        if (read <= 0) return // «доставлено» на экране не показывается — запрос не нужен
        if (d.optString("user") == me?.id) {
            val row = rawChats[chatId] ?: return
            if (read >= (row.optJSONObject("last")?.optLong("created") ?: 0L)) { row.put("unread", 0); row.put("mentions", 0); replaceRow(chatId, row) }
            return
        }
        // Как сайт (app.js, событие receipt): время прочтения участника меняется на месте.
        val row = rawChats[chatId] ?: return
        val members = row.optJSONArray("members") ?: return
        var changed = false
        for (i in 0 until members.length()) {
            val m = members.optJSONObject(i) ?: continue
            if (m.optString("user_id") == d.optString("user") && m.optLong("read_at") < read) { m.put("read_at", read); changed = true }
        }
        if (changed) replaceRow(chatId, row)
    }

    /** Черновик с другого устройства: меняем строку на месте. */
    private fun applyDraft(d: JSONObject) {
        val chatId = d.optString("chat")
        val row = rawChats[chatId] ?: return
        val body = d.optString("body")
        if (body.isBlank()) row.remove("draft") else row.put("draft", JSONObject().put("body", body).put("updated", d.optLong("updated")))
        replaceRow(chatId, row)
    }

    /** Ответ сервера на отправку: сообщение сразу в ленту и в строку чата, без перезагрузки чата. */
    internal suspend fun acceptSent(chat: String, response: Any?) {
        val o = (response as? JSONObject)?.takeIf { it.has("id") && it.has("chat_id") }
        if (o == null) { runCatching { loadMessages(chat) }; refreshChat(chat); return }
        runCatching { upsert(chat, listOf(reveal(JSONObject(o.toString())))) }
        runCatching { touchChat(chat, o, fresh = false) }
    }

    /** Одно сообщение после действия с ним (голос, чек-лист, игра) — вместо перезагрузки 60 последних. */
    suspend fun reloadMessage(chat: String, id: String) {
        val o = runCatching { api.obj("/messages/${enc(id)}") }.getOrNull()
        if (o != null && o.has("id")) upsert(chat, listOf(reveal(o))) else loadMessages(chat)
    }

    /** Сообщения открытого чата: из памяти, если они актуальны, иначе с сервера. */
    suspend fun ensureMessages(chat: String) {
        if (chat in freshChats && _messages.value.containsKey(chat) && events.state.value == Events.State.ONLINE) return
        loadMessages(chat)
    }

    private suspend fun onEvent(name: String, data: JSONObject) {
        when (name) {
            "session-ended" -> { Calls.stop(); signedOut() }
            "call" -> Calls.onCall(data)
            "signal" -> Calls.onSignal(data)
            "message" -> {
                val chatId = data.optString("chat")
                val raw = data.optJSONObject("message")
                if (raw != null) {
                    val m = reveal(raw)
                    val existed = _messages.value[chatId]?.any { it.id == m.id || (m.clientId != null && it.clientId == m.clientId) } == true
                    upsert(chatId, listOf(m))
                    touchChat(chatId, raw, fresh = !existed)
                    if (!existed && !m.deleted && m.userId != me?.id) {
                        if (visibleChat == chatId && foreground) markRead(chatId, m.id)
                        else onIncoming?.invoke(_chats.value.firstOrNull { it.id == chatId }, m)
                    }
                } else if (data.has("id")) {
                    if (_messages.value.containsKey(chatId)) runCatching { reloadMessage(chatId, data.optString("id")) }
                    refreshChatSoon(chatId, 3_000)
                }
                _typing.update { it - chatId }
            }
            "receipt" -> applyReceipt(data)
            "typing" -> {
                val chat = data.optString("chat")
                if (data.optString("user") != me?.id) _typing.update { it + (chat to (data.optString("name") to System.currentTimeMillis())) }
            }
            "draft" -> applyDraft(data)
            "refresh", "chat-cleared" -> data.optString("chat").ifBlank { null }?.let { if (name == "chat-cleared") { freshChats.remove(it); refreshChat(it) } else refreshChatSoon(it, 3_000) } ?: refreshChats()
            "chat-deleted" -> { val id = data.optString("chat"); _chats.update { list -> list.filterNot { it.id == id } }; saveChats() }
            "profile-updated", "settings" -> runCatching { refreshMe() }
            "stories" -> refreshStoriesSoon()
        }
    }

    // ---------- действия с чатами (как меню чата на сайте) ----------

    suspend fun togglePin(chat: String): Boolean {
        var pinned = false
        updateSettings { next ->
            val list = pins.toMutableList(); pinned = chat in list
            if (pinned) list.remove(chat) else list.add(chat)
            next.put("pins", JSONArray(list))
        }
        return !pinned
    }

    /**
     * PATCH /me заменяет настройки целиком, поэтому сначала берём свежие с сервера
     * (их могли изменить на сайте), иначе стёрли бы папки, тему и остальное.
     */
    suspend fun updateSettings(change: (JSONObject) -> Unit) {
        refreshMe()
        if (!settingsLoaded) error("Настройки не загружены")
        val next = JSONObject(_settings.value.toString())
        change(next)
        api.call("/me", "PATCH", JSONObject().put("settings", next))
        _settings.value = next
        runCatching { File(cacheDir, "settings.json").writeText(next.toString()) }
    }

    /** off, hour, hours8, day, week, forever — как в окне «Уведомления» на сайте. */
    suspend fun mute(chat: String, duration: String) {
        api.call("/chat-mute", "POST", JSONObject().put("chat", chat).put("duration", duration))
        _chats.update { l -> l.map { if (it.id == chat) it.copy(muted = duration != "off") else it } }
    }

    suspend fun markChatRead(chat: Chat) { chat.last?.let { markRead(chat.id, it.id) } }

    suspend fun clearHistory(chat: String, forEveryone: Boolean) {
        api.call("/chats/${enc(chat)}/clear", "POST", JSONObject().put("forEveryone", forEveryone))
        _messages.update { it + (chat to emptyList()) }; saveMessages(chat)
        _chats.update { l -> l.map { if (it.id == chat) it.copy(last = null, unread = 0) else it } }
    }

    suspend fun deleteChat(chat: String, forEveryone: Boolean) {
        api.call("/chats/${enc(chat)}/hide", "POST", JSONObject().put("forEveryone", forEveryone))
        _chats.update { l -> l.filterNot { it.id == chat } }; saveChats()
    }

    suspend fun deleteCommunity(chat: String) {
        api.call("/communities/${enc(chat)}", "DELETE", JSONObject())
        _chats.update { l -> l.filterNot { it.id == chat } }; saveChats()
    }

    suspend fun leave(chat: String) {
        api.call("/communities/${enc(chat)}/leave", "POST", JSONObject())
        _chats.update { l -> l.filterNot { it.id == chat } }; saveChats()
    }

    suspend fun block(userId: String) { api.call("/blocks", "POST", JSONObject().put("target", userId)) }

    suspend fun createChat(kind: String, title: String, users: List<String>): Chat {
        val o = api.obj("/chats", "POST", JSONObject().put("kind", kind).put("title", title).put("users", JSONArray(users)))
        val c = Chat.parse(o, me?.id ?: "")
        _chats.update { l -> listOf(c) + l.filterNot { it.id == c.id } }; saveChats()
        return c
    }

    suspend fun savedChat(): String = api.obj("/chats/saved", "POST", JSONObject()).getString("id").also { runCatching { refreshChats() } }

    // ---------- профиль и устройства (как «Ваш профиль» и «Устройства» на сайте) ----------

    suspend fun updateProfile(name: String, bio: String) {
        api.call("/me", "PATCH", JSONObject().put("name", name.trim()).put("bio", bio.trim()))
        refreshMe()
    }

    /** Фото профиля: сжимаем как фото в чате, загружаем и ставим через PATCH /me {avatar}. */
    suspend fun setAvatar(uri: android.net.Uri) {
        val out = media.prepare(uri, asPhoto = true)
        try {
            val r = media.upload(out.file, out.type, out.name, withPreview = false)
            api.call("/me", "PATCH", JSONObject().put("avatar", r.getString("id")))
        } finally { out.file.delete() }
        refreshMe()
    }

    /** Загрузка картинки для обоев/публичного фото: возвращает id медиа. */
    suspend fun uploadImage(uri: android.net.Uri): String {
        val out = media.prepare(uri, asPhoto = true)
        try { return media.upload(out.file, out.type, out.name, withPreview = false).getString("id") } finally { out.file.delete() }
    }

    data class Session(val id: String, val agent: String, val created: Long, val active: Long, val current: Boolean)

    suspend fun sessions(): List<Session> {
        val a = api.arr("/sessions")
        return (0 until a.length()).map { a.getJSONObject(it) }.map {
            Session(it.optString("id"), it.optString("agent"), it.optLong("created"), it.optLong("active"), it.optBoolean("current"))
        }.sortedWith(compareByDescending<Session> { it.current }.thenByDescending { it.active })
    }

    /** id сеанса или "all" — завершить все, кроме текущего. */
    suspend fun endSession(id: String) { api.call("/sessions", "DELETE", JSONObject().put("id", id)) }

    // ---------- AI (вкладка «AI» на сайте: /api/ai/chat, поток событий) ----------

    data class AiConfig(val configured: Boolean, val enabled: Boolean, val name: String, val model: String?, val settings: JSONObject)
    data class AiTurn(val role: String, val text: String)

    suspend fun aiConfig(): AiConfig {
        val r = api.obj("/ai/config")
        val s = r.optJSONObject("settings") ?: JSONObject()
        val model = s.optString("model").ifBlank { r.optJSONArray("models")?.optString(0) }?.ifBlank { null }
        return AiConfig(r.optBoolean("configured"), s.optBoolean("enabled"), if (s.optString("assistant") == "cipherion") "Cipherion AI" else "Cypher", model, s)
    }

    /** История диалога без команд для компьютера (их сайт показывает во вкладке «Управление ПК»). */
    suspend fun aiHistory(): List<AiTurn> {
        val a = api.arr("/ai/history")
        val rows = (0 until a.length()).map { a.getJSONObject(it) }
        val out = mutableListOf<AiTurn>()
        var i = 0
        while (i < rows.size) {
            val m = rows[i]
            if (m.optString("scope") == "pc") { i++; continue }
            if (m.optString("role") == "user" && m.optString("body").startsWith("💻 ")) {
                val next = rows.getOrNull(i + 1)
                i += if (next != null && next.optString("role") == "assistant" && next.optString("scope").isEmpty()) 2 else 1
                continue
            }
            out += AiTurn(m.optString("role"), m.optString("body")); i++
        }
        return out
    }

    suspend fun aiClear() { api.call("/ai/history", "DELETE") }

    /** Включает AI так же, как галочка «Включить AI» в настройках сайта. */
    suspend fun aiEnable(current: JSONObject) {
        updateSettings { it.put("ai", JSONObject(current.toString()).put("enabled", true)) }
    }

    /**
     * Вопрос ассистенту. Ответ приходит потоком: event: delta {text}, error {error}, done.
     * Кусочки текста передаются в [onDelta]; ошибки сервера бросаются как ApiException.
     */
    suspend fun aiAsk(text: String, chat: String? = null, onAction: (JSONObject) -> Unit = {}, onDelta: (String) -> Unit) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("text", text).apply { if (chat != null) put("chat", chat) }.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val req = okhttp3.Request.Builder().url(api.url("/ai/chat")).header("Accept", "text/event-stream").post(body).build()
        val call = api.streamClient.newBuilder().readTimeout(150, java.util.concurrent.TimeUnit.SECONDS).build().newCall(req)
        val job = kotlinx.coroutines.currentCoroutineContext()[kotlinx.coroutines.Job]
        val handle = job?.invokeOnCompletion { call.cancel() }
        try {
            call.execute().use { res ->
                if (!res.isSuccessful) {
                    val o = runCatching { JSONObject(res.body?.string().orEmpty()) }.getOrNull()
                    throw ApiException(res.code, o?.optString("error")?.ifBlank { null } ?: "Ошибка сервера (${res.code})")
                }
                val source = res.body!!.source()
                var event = ""; var data = StringBuilder(); var done = false
                while (true) {
                    val line = source.readUtf8Line() ?: break
                    when {
                        line.startsWith("event:") -> event = line.substring(6).trim()
                        line.startsWith("data:") -> data.append(line.substring(5).trim())
                        line.isEmpty() -> {
                            if (data.isNotEmpty()) {
                                val d = runCatching { JSONObject(data.toString()) }.getOrNull() ?: JSONObject()
                                when (event) {
                                    "delta" -> d.optString("text").takeIf { it.isNotEmpty() }?.let { t -> withContext(Dispatchers.Main) { onDelta(t) } }
                                    "error" -> throw ApiException(502, d.optString("error").ifBlank { "AI не ответил" })
                                    "done" -> done = true
                                    "action" -> withContext(Dispatchers.Main) { onAction(d) }
                                }
                            }
                            event = ""; data = StringBuilder()
                        }
                    }
                    if (done) break
                }
                if (!done) throw ApiException(0, "Соединение прервано. Повторите запрос.")
            }
        } finally { handle?.dispose() }
    }

    // ---------- Cypher на компьютере (public/cypher-link.js) ----------

    data class PcLink(val id: String, val device: String, val online: Boolean, val lastSeen: Long, val created: Long)

    suspend fun cypherLinks(): List<PcLink> {
        val a = api.obj("/cypher/links").optJSONArray("links") ?: JSONArray()
        return (0 until a.length()).map { a.getJSONObject(it) }.map { PcLink(it.optString("id"), it.optString("device"), it.optBoolean("online"), it.optLong("lastSeen"), it.optLong("created")) }
    }

    /** runOnPC(): команда уходит на компьютер, ответ ждём до 11 минут (сервер держит запрос до 20 с). */
    suspend fun runOnPc(link: String, text: String, status: (String) -> Unit): String {
        val sent = api.obj("/cypher/remote", "POST", JSONObject().put("link", link).put("text", text))
        status(if (sent.optBoolean("online")) "Отправлено на компьютер…" else "Компьютер не в сети. Команда подождёт до 10 минут, пока он включится…")
        val started = System.currentTimeMillis()
        while (System.currentTimeMillis() - started < 11 * 60 * 1000) {
            val r = api.obj("/cypher/remote/result?id=" + enc(sent.optString("id")) + "&timeout=20")
            when (r.optString("status")) {
                "done" -> return r.optString("reply")
                "expired" -> throw ApiException(410, r.optString("error").ifBlank { "Команда не выполнена" })
                "running" -> status("Cypher выполняет на компьютере…")
                else -> status(if (r.optBoolean("online")) "Отправлено на компьютер…" else "Компьютер не в сети. Жду, пока он включится…")
            }
        }
        throw ApiException(0, "Компьютер долго не отвечает. Проверьте, что Cypher запущен.")
    }

    // ---------- действия с сообщениями ----------

    /** Голос в опросе: как data-vote на сайте (один ответ или переключение в «нескольких»). */
    suspend fun vote(m: Message, choice: Int) {
        val p = m.poll ?: return
        val choices = if (p.multiple) (if (choice in p.mine) p.mine - choice else p.mine + choice) else listOf(choice)
        api.call("/messages/${enc(m.id)}/vote", "POST", JSONObject().put("choices", JSONArray(choices)))
        runCatching { reloadMessage(m.chatId, m.id) }
    }

    /**
     * Новый опрос или чек-лист, как pollRequest() в public/e2e.js: в зашифрованном чате вопрос и тексты
     * уходят в шифртексте (b и p = {o, d, x}), а серверу достаются номера вариантов «1», «2»…
     */
    suspend fun createPoll(chat: String, question: String, poll: JSONObject) {
        val options = poll.getJSONArray("options")
        val body = JSONObject().put("kind", "poll").put("clientMessageId", randomId())
        val plan = runCatching { sealPlan(chat) }.getOrNull()
        if (plan != null) {
            val content = JSONObject().put("b", question).put("t", System.currentTimeMillis())
                .put("p", JSONObject().put("o", options).put("d", poll.optString("description")).put("x", poll.optString("explanation")))
            val envelope = withContext(Dispatchers.Default) { E2E.seal(chat, plan.first.id!!, plan.first.ecdsa, plan.second, content) }
            val numbered = JSONArray((1..options.length()).map { it.toString() })
            body.put("e2e", envelope.toJson()).put("poll", JSONObject(poll.toString()).put("options", numbered).put("description", "").put("explanation", ""))
        } else body.put("body", question).put("poll", poll)
        acceptSent(chat, api.call("/chats/${enc(chat)}/messages", "POST", body))
    }

    // ---------- стикеры (public/sticker-panel.js) ----------

    data class StickerPack(val id: String, val title: String)

    /** Свои и установленные наборы стикеров (без наборов эмодзи). */
    suspend fun stickerPacks(): List<StickerPack> {
        val seen = mutableSetOf<String>()
        return listOf("mine", "installed").flatMap { mode ->
            val a = runCatching { api.arr("/packs?mode=$mode") }.getOrDefault(JSONArray())
            (0 until a.length()).map { a.getJSONObject(it) }
        }.filter { it.optString("kind") != "emoji" && seen.add(it.optString("id")) }
            .map { StickerPack(it.optString("id"), it.optString("title")) }
    }

    private fun stickers(a: JSONArray): List<Sticker> = (0 until a.length()).mapNotNull { a.optJSONObject(it) }.mapNotNull { Sticker.parse(it, "sticker", it.optString("id")) }

    suspend fun packStickers(pack: String): List<Sticker> = stickers(api.obj("/packs/${enc(pack)}").optJSONArray("items") ?: JSONArray())
    suspend fun recentStickers(): List<Sticker> = stickers(api.arr("/stickers/recent"))

    /**
     * Отправка стикера, как outbox.js: стикер из встроенного набора (id вида v1-…) в зашифрованном чате
     * уходит внутри шифртекста (s), остальные — открытым id через /stickers/send.
     */
    suspend fun sendSticker(chat: String, id: String) {
        val body = JSONObject().put("chat", chat).put("clientMessageId", randomId())
        val plan = if (Regex("^v\\d+-[a-z0-9-]+$").matches(id)) runCatching { sealPlan(chat) }.getOrNull() else null
        if (plan != null) {
            val content = JSONObject().put("b", "").put("t", System.currentTimeMillis()).put("s", id)
            body.put("e2e", withContext(Dispatchers.Default) { E2E.seal(chat, plan.first.id!!, plan.first.ecdsa, plan.second, content) }.toJson())
        } else body.put("sticker", id)
        acceptSent(chat, api.call("/stickers/send", "POST", body))
    }

    data class Reader(val name: String, val avatar: String?, val at: Long)
    data class Readers(val read: List<Reader>, val unread: Int, val hidden: Int)

    /** «Кто прочитал» (только автор, только в группах), как readersDialog на сайте. */
    suspend fun readers(m: Message): Readers {
        val r = api.obj("/messages/${enc(m.id)}/readers")
        val read = r.optJSONArray("read")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { Reader(it.optString("name"), it.optString("avatar").ifBlank { null }?.takeUnless { v -> v == "null" }, it.optLong("at")) } }.orEmpty()
        val hidden = r.optInt("hidden")
        return Readers(read, (r.optInt("total") - read.size - hidden).coerceAtLeast(0), hidden)
    }

    /** Отметить пункт чек-листа (public/checklists.js). */
    suspend fun toggleChecklist(m: Message, item: Int) {
        api.call("/polls/${enc(m.id)}/check", "POST", JSONObject().put("item", item).put("done", m.poll?.done?.containsKey(item) != true))
        runCatching { reloadMessage(m.chatId, m.id) }
    }

    /** Одна точка геопозиции: тело {"lat","lng","acc"}; в зашифрованном чате запечатывается как текст. */
    fun sendLocation(chat: String, lat: Double, lng: Double, acc: Int) {
        val body = JSONObject().put("lat", Math.round(lat * 1e6) / 1e6).put("lng", Math.round(lng * 1e6) / 1e6).put("acc", acc).toString()
        send(chat, body, kind = "location")
    }


    suspend fun pinMessage(m: Message, pinned: Boolean) {
        api.call("/messages/${enc(m.id)}", "PATCH", JSONObject().put("pinned", pinned))
        upsert(m.chatId, listOf(m.copy(pinned = pinned, raw = m.raw?.put("pinned", pinned))))
    }

    suspend fun pinned(chat: String): List<Message> {
        val a = api.arr("/chats/${enc(chat)}/pinned")
        return (0 until a.length()).map { reveal(a.getJSONObject(it)) }
    }

    /** Пересылка как forwardMessages() на сайте: в зашифрованный чат текст и ключ файла запечатываются заново. */
    suspend fun forward(m: Message, target: String) {
        val body = JSONObject().put("chat", target).put("clientMessageId", randomId())
        val plan = runCatching { sealPlan(target) }.getOrNull()
        val text = if (m.locked) "" else m.body
        val envelope = if (plan != null && (text.isNotBlank() || m.file != null) && m.kind != "sticker") {
            val content = JSONObject().put("b", text).put("t", System.currentTimeMillis())
            m.file?.let { content.put("f", it.toJson()) }; m.wave?.let { content.put("w", it) }
            withContext(Dispatchers.Default) { E2E.seal(target, plan.first.id!!, plan.first.ecdsa, plan.second, content) }
        } else null
        if (envelope != null) body.put("e2e", envelope.toJson()) else body.put("body", text)
        api.call("/messages/${enc(m.id)}/forward", "POST", body)
        refreshChat(target)
    }

    // ---------- истории ----------

    private var storiesJob: kotlinx.coroutines.Job? = null
    /** Несколько событий «stories» подряд — одна загрузка. */
    private fun refreshStoriesSoon() {
        if (storiesJob?.isActive == true) return
        storiesJob = scope.launch { kotlinx.coroutines.delay(2_000); runCatching { loadStories() } }
    }

    suspend fun loadStories() {
        lastStories = System.currentTimeMillis()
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
        lastFullRefresh = System.currentTimeMillis()
        saveChats()
    }

    private fun refreshChat(chatId: String) {
        if (chatId.isBlank()) return
        refreshedAt[chatId] = System.currentTimeMillis()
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
        freshChats += chat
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

    fun send(chat: String, text: String, replyTo: String? = null, kind: String = "text", mentions: List<String> = emptyList(), effect: String? = null, ghost: Boolean = false): String? {
        val user = me ?: return null
        val clientId = randomId()
        val pending = Message(id = "local-$clientId", chatId = chat, userId = user.id, author = user, kind = kind, body = text,
            created = System.currentTimeMillis(), replyTo = replyTo, clientId = clientId, state = SendState.PENDING, mentions = mentions, effect = effect, ghost = ghost)
        _messages.update { it + (chat to (it[chat].orEmpty() + pending)) }
        scope.launch { deliver(chat, pending) }
        return clientId
    }

    /** Вложение: фото, видео, файл, голосовое или кружок. Сразу появляется в ленте, отправляется в фоне. */
    fun sendFile(chat: String, out: Outgoing, kind: String, caption: String = "", replyTo: String? = null, wave: String? = null) {
        val user = me ?: return
        val clientId = randomId()
        val pending = Message(id = "local-$clientId", chatId = chat, userId = user.id, author = user, kind = kind, body = caption,
            created = System.currentTimeMillis(), replyTo = replyTo, clientId = clientId, state = SendState.PENDING,
            mediaName = out.name, mediaType = out.type, mediaSize = out.file.length(), localPath = out.file.path, localType = out.type, wave = wave)
        _messages.update { it + (chat to (it[chat].orEmpty() + pending)) }
        scope.launch { deliver(chat, pending) }
    }

    fun retry(m: Message) {
        _messages.update { all -> all + (m.chatId to all[m.chatId].orEmpty().map { if (it.clientId == m.clientId) it.copy(state = SendState.PENDING) else it }) }
        scope.launch { deliver(m.chatId, m) }
    }

    private suspend fun deliver(chat: String, m: Message) {
        try {
            val body = JSONObject().put("kind", m.kind).put("clientMessageId", m.clientId)
            m.replyTo?.let { body.put("reply", it) }
            if (m.mentions.isNotEmpty()) body.put("mentions", org.json.JSONArray(m.mentions))
            if (m.effect != null && m.kind == "text") body.put("effect", m.effect)
            if (m.ghost) body.put("ghost", true)
            val plan = runCatching { sealPlan(chat) }.getOrNull()
            val content = JSONObject().put("b", m.body).put("t", System.currentTimeMillis())
            var meta: FileMeta? = null
            if (m.localPath != null) {
                val out = Outgoing(File(m.localPath), m.localType ?: "application/octet-stream", m.mediaName ?: "file")
                if (!out.file.exists()) error("Файл больше недоступен")
                if (plan != null && out.file.length() <= 200L * 1024 * 1024) {
                    val (sealed, fm) = withContext(Dispatchers.IO) { media.seal(out) }
                    try { body.put("media", media.upload(sealed, SEALED_TYPE, "encrypted.bin", false).getString("id")) } finally { sealed.delete() }
                    meta = fm; content.put("f", fm.toJson())
                } else body.put("media", media.upload(out.file, out.type, out.name, m.kind == "photo").getString("id"))
            }
            m.wave?.let { content.put("w", it) }
            val envelope = if (plan != null && (m.body.isNotBlank() || meta != null)) withContext(Dispatchers.Default) { E2E.seal(chat, plan.first.id!!, plan.first.ecdsa, plan.second, content) } else null
            if (meta != null && envelope == null) error("Не удалось зашифровать вложение")
            if (envelope != null) body.put("e2e", envelope.toJson()) else { body.put("body", m.body); m.wave?.let { body.put("wave", it) } }
            val r = api.obj("/chats/${enc(chat)}/messages", "POST", body)
            if (envelope != null) { r.put("body", m.body); r.put("_enc", true); r.remove("e2e"); meta?.let { r.put("_file", it.toJson()) }; m.wave?.let { r.put("wave", it) } }
            val sent = Message.parse(r).let { if (m.localPath != null) it.copy(localPath = m.localPath, localType = m.localType) else it }
            upsert(chat, listOf(sent))
            runCatching { touchChat(chat, r, fresh = false) }
        } catch (e: Exception) {
            _messages.update { all -> all + (chat to all[chat].orEmpty().map { if (it.clientId == m.clientId) it.copy(state = SendState.FAILED) else it }) }
        }
    }

    suspend fun edit(m: Message, text: String) {
        val body = JSONObject()
        val content = JSONObject().put("b", text).put("t", System.currentTimeMillis())
        m.file?.let { content.put("f", it.toJson()) }; m.wave?.let { content.put("w", it) }
        val envelope = if (m.encrypted) sealFor(m.chatId, content) else null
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
    private suspend fun sealPlan(chat: String): Pair<DeviceKeys.Device, List<E2E.Target>>? {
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
        return dev to targets
    }

    internal suspend fun sealFor(chat: String, content: JSONObject): E2E.Envelope? {
        val (dev, targets) = sealPlan(chat) ?: return null
        return withContext(Dispatchers.Default) { E2E.seal(chat, dev.id!!, dev.ecdsa, targets, content) }
    }

    private val opened = ConcurrentHashMap<String, JSONObject>()

    /**
     * Открывает зашифрованное сообщение. Кешируется только расшифрованное содержимое (по шифртексту):
     * остальные поля (реакции, голоса в опросе, закреп) каждый раз берутся свежие из ответа сервера.
     */
    private suspend fun revealRaw(o: JSONObject): JSONObject {
        val e2e = o.opt("e2e") as? String ?: return o
        if (o.optBoolean("deleted")) return o
        val cacheKey = o.optString("id") + ":" + sha(e2e)
        val out = JSONObject(o.toString()); out.remove("e2e"); out.put("_enc", true)
        val patch = opened[cacheKey] ?: try {
            val dev = ensureDevice()
            val env = E2E.Envelope.parse(e2e)
            val sender = senderKeys[env.from] ?: api.obj("/e2e/devices/" + enc(env.from)).also { senderKeys[env.from] = it }
            if (sender.optString("user") != o.optString("user_id")) throw SecurityException("foreign device")
            val result = withContext(Dispatchers.Default) { E2E.open(o.optString("chat_id"), env, sender.getString("ecdsa"), dev?.id, dev?.ecdh) }
            // Нет ключа для этого устройства: сообщение написано до входа — открыть через грант ключа истории.
            val got = result ?: o.optJSONObject("grant")?.let { g ->
                val h = historyKey()?.takeIf { it.keyId == g.optString("key") } ?: return@let null
                val raw = History.openGrant(h, o.optString("id"), g.getString("iv"), g.getString("k"))
                E2E.Opened(E2E.decryptContent(o.optString("chat_id"), env, raw), raw)
            }
            if (result != null && o.optJSONObject("grant") == null) grantLater(o.optString("id"), result.contentKey)
            if (got == null) JSONObject().put("body", "🔒 Сообщение отправлено до входа на этом устройстве. Перенесите историю: Настройки → Устройства → Перенос истории").put("_locked", true)
            else {
                val x = got.content
                JSONObject().apply {
                    put("body", x.optString("b"))
                    x.optString("q").ifBlank { null }?.let { put("quote", it.take(1000)) }
                    x.optJSONObject("f")?.let { put("_file", it) }
                    x.optString("w").takeIf { Regex("^[a-v]{8,128}$").matches(it) }?.let { put("wave", it) }
                    // Стикер: id приходит в шифртексте (как applyExtras в public/e2e.js).
                    x.optString("s").takeIf { o.optString("kind") == "sticker" && Regex("^[a-zA-Z0-9_-]{1,100}$").matches(it) }?.let { put("body", it) }
                    x.optJSONObject("p")?.let { put("_p", it) }
                }.also { opened[cacheKey] = it }
            }
        } catch (e: Exception) {
            JSONObject().put("body", "⚠️ Не удалось расшифровать или проверить сообщение").put("_locked", true)
        }
        patch.keys().forEach { k -> out.put(k, patch.get(k)) }
        return out
    }

    internal suspend fun reveal(o: JSONObject): Message = Message.parse(revealRaw(o))

    /** Текст в чат с дополнительными полями (тема форума и т. п.), с шифрованием, если оно включено в чате. */
    internal suspend fun postText(chat: String, text: String, extra: JSONObject = JSONObject(), kind: String = "text"): Message {
        val body = JSONObject(extra.toString()).put("kind", kind).put("clientMessageId", randomId())
        val plan = runCatching { sealPlan(chat) }.getOrNull()
        val envelope = plan?.let { withContext(Dispatchers.Default) { E2E.seal(chat, it.first.id!!, it.first.ecdsa, it.second, JSONObject().put("b", text).put("t", System.currentTimeMillis())) } }
        if (envelope != null) body.put("e2e", envelope.toJson()) else body.put("body", text)
        val r = api.obj("/chats/${enc(chat)}/messages", "POST", body)
        if (envelope != null) { r.put("body", text); r.put("_enc", true); r.remove("e2e") }
        return Message.parse(r)
    }

    // ---------- ключ истории (public/e2e.js: historyKey, grantLater) ----------

    private var history: Pair<Long, History.Key?>? = null
    private val historyLock = kotlinx.coroutines.sync.Mutex()
    private val grantQueue = ConcurrentHashMap<String, Pair<String, History.Grant>>()
    private var grantJob: kotlinx.coroutines.Job? = null

    /** Ключ истории этого устройства или null, если его нужно перенести с другого устройства. */
    internal suspend fun historyKey(refresh: Boolean = false): History.Key? = historyLock.withLock {
        val user = me?.id ?: return@withLock null
        history?.takeIf { !refresh && System.currentTimeMillis() - it.first < 300_000 }?.let { return@withLock it.second }
        val result = runCatching {
            val local = withContext(Dispatchers.IO) { keys.loadHistory(user) }
            val dev = ensureDevice() ?: return@runCatching null
            val server = api.obj("/e2e/history")
            val serverId = server.optString("keyId").takeIf { it.isNotBlank() && it != "null" }
            when {
                local != null && serverId == local.keyId -> local
                local != null && serverId != null -> { keys.dropHistory(user); null }
                serverId == null -> {
                    // Ключа ещё нет: его создаёт самое старое устройство (или это, если ключ уже был здесь).
                    val key = local ?: History.newKey()
                    val r = api.obj("/e2e/history", "POST", JSONObject().put("keyId", key.keyId).put("device", dev.id))
                    if (r.optString("keyId") == key.keyId) key.also { keys.saveHistory(user, it) } else null
                }
                else -> null
            }
        }.getOrElse { return@withLock history?.second }
        history = System.currentTimeMillis() to result
        result
    }

    /** Перечитать открытый чат (после переноса ключа истории старые сообщения открываются). */
    fun refreshVisible() { visibleChat?.let { scope.launch { runCatching { loadMessages(it) } } } }

    internal fun historyStored(key: History.Key) {
        val user = me?.id ?: return
        keys.saveHistory(user, key); history = System.currentTimeMillis() to key; opened.clear()
    }

    private fun grantLater(messageId: String, contentKey: ByteArray) {
        if (messageId.isBlank() || messageId.startsWith("local:")) return
        scope.launch {
            val h = historyKey() ?: return@launch
            grantQueue[messageId] = h.keyId to History.grant(h, messageId, contentKey)
            grantJob?.cancel()
            grantJob = scope.launch { kotlinx.coroutines.delay(1500); flushGrants() }
        }
    }

    internal suspend fun flushGrants() {
        val items = grantQueue.entries.toList(); items.forEach { grantQueue.remove(it.key) }
        items.groupBy { it.value.first }.forEach { (keyId, list) ->
            list.chunked(500).forEach { part ->
                runCatching {
                    api.obj("/e2e/grants", "POST", JSONObject().put("keyId", keyId).put("items", JSONArray().apply {
                        part.forEach { put(JSONObject().put("m", it.key).put("iv", it.value.second.iv).put("k", it.value.second.k)) }
                    }))
                }
            }
        }
    }

    /** Проходит недавнюю переписку, чтобы для неё были гранты до переезда на новый телефон (prepareHistory). */
    internal suspend fun prepareHistory(progress: (Int) -> Unit) {
        historyKey() ?: return
        var done = 0
        val list = api.arr("/chats")
        for (i in 0 until list.length()) {
            val chat = list.getJSONObject(i)
            if (chat.optString("kind") !in setOf("direct", "group", "saved")) continue
            var before: Long? = null; var beforeId: String? = null
            for (page in 0 until 50) {
                val q = if (before != null) "?before=$before&beforeId=" + enc(beforeId!!) else ""
                val rows = runCatching { api.arr("/chats/${enc(chat.getString("id"))}/messages$q") }.getOrNull() ?: break
                if (rows.length() == 0) break
                var first: JSONObject? = null
                for (j in 0 until rows.length()) {
                    val r = rows.getJSONObject(j); runCatching { revealRaw(r) }
                    if (first == null || r.optLong("created") < first.optLong("created") || (r.optLong("created") == first.optLong("created") && r.optString("id") < first.optString("id"))) first = r
                }
                done += rows.length(); progress(done)
                before = first!!.optLong("created"); beforeId = first.optString("id")
                if (rows.length() < 60) break
            }
        }
        kotlinx.coroutines.delay(1700); flushGrants()
    }

    /** Только для тестов интерфейса: показать заданные данные без сервера. */
    @androidx.annotation.VisibleForTesting
    fun preview(me: User, chats: List<Chat>, messages: Map<String, List<Message>>, stories: List<Story> = emptyList(), event: StoryEvent? = null, settings: JSONObject = JSONObject()) {
        _auth.value = Auth.SignedIn(me); _chats.value = chats; _messages.value = messages; _stories.value = stories; _storyEvent.value = event; _settings.value = settings
    }

    // ---------- утилиты ----------

    private fun enc(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
    private fun sha(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }.take(24)
    private fun randomId(): String {
        val chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-"
        val r = java.security.SecureRandom(); return (1..24).map { chars[r.nextInt(chars.length)] }.joinToString("")
    }
}
