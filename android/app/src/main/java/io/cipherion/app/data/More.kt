package io.cipherion.app.data

import org.json.JSONArray
import org.json.JSONObject

/**
 * Запросы 0.7.0: регистрация и вход по email, восстановление пароля, управление группами и
 * каналами, отложенные публикации, комментарии, темы, кнопки ботов и мини-приложения,
 * превью ссылок, AI-переписать, расшифровка голосовых, истории, приглашения, GIF.
 * Пути и тела запросов — те же, что у веб-версии (файлы public/ на сайте).
 */
private fun enc(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
private fun JSONArray?.objects(): List<JSONObject> = this?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()

// ---------- вход и регистрация (email-auth.js, password-auth.js, recovery.js) ----------

/** {email, passwordless, passwordRegistration}: включён ли на сервере вход по email. */
suspend fun Repository.authConfig(): JSONObject = runCatching { api.obj("/auth/config") }.getOrElse { JSONObject().put("email", false).put("passwordRegistration", true) }

data class EmailChallenge(val id: String, val email: String, val purpose: String)

suspend fun Repository.emailStart(purpose: String, email: String, firstName: String = "", lastName: String = "", childBirth: String? = null): EmailChallenge {
    val body = JSONObject().put("purpose", purpose).put("email", email.trim()).put("firstName", firstName.trim()).put("lastName", lastName.trim())
    if (childBirth != null) body.put("child", true).put("birth", childBirth)
    val r = api.obj("/auth/email/start", "POST", body)
    return EmailChallenge(r.getString("challengeId"), r.optString("email", email), purpose)
}

/** Подтверждение кода. Если нужен облачный пароль или код 2FA — ApiException с need. Ответ {user, familyCode?}: войти — signedInWith(). */
suspend fun Repository.emailConfirm(ch: EmailChallenge, code: String, cloudPassword: String? = null, secondFactor: String? = null): JSONObject {
    val body = JSONObject().put("challengeId", ch.id).put("code", code.trim())
    if (!cloudPassword.isNullOrEmpty()) body.put("cloudPassword", cloudPassword)
    if (!secondFactor.isNullOrBlank()) body.put("secondFactor", secondFactor.trim())
    return api.obj("/auth/email/confirm", "POST", body)
}

/** Регистрация по username и паролю, если email на сервере не настроен. */
suspend fun Repository.registerWithPassword(name: String, username: String, password: String, childBirth: String? = null): JSONObject {
    val body = JSONObject().put("register", true).put("name", name.trim()).put("username", username.trim().lowercase()).put("password", password)
    if (childBirth != null) body.put("child", true).put("birth", childBirth)
    return api.obj("/auth", "POST", body)
}

/** Новый пароль по ключу восстановления. Возвращает новый ключ — старый больше не действует. */
suspend fun Repository.resetPassword(username: String, key: String, password: String, code: String?): JSONObject {
    val body = JSONObject().put("username", username.trim().lowercase()).put("key", key.trim()).put("password", password)
    if (!code.isNullOrBlank()) body.put("code", code.trim())
    return api.obj("/auth/password-reset", "POST", body)
}

suspend fun Repository.recoveryKeyStatus(): JSONObject = api.obj("/recovery-key")
/** Действия безопасности подтверждаются текущим паролем, а у аккаунтов без пароля — кодом из email (approvalToken). */
suspend fun Repository.newRecoveryKey(password: String): String = api.obj("/recovery-key", "POST", JSONObject().put("password", password)).optString("recoveryKey")
suspend fun Repository.changePassword(password: String, next: String) { api.call("/password", "POST", JSONObject().put("password", password).put("newPassword", next)) }
suspend fun Repository.cloudPasswordEnabled(): Boolean = api.obj("/auth/cloud-password").optBoolean("enabled")
suspend fun Repository.setCloudPassword(current: String?, password: String?) {
    val body = JSONObject().apply { current?.let { put("current", it) }; password?.let { put("password", it) } }
    api.call("/auth/cloud-password", if (password == null) "DELETE" else "POST", body)
}
suspend fun Repository.securityApproval(challenge: EmailChallenge, code: String): String = api.obj("/auth/email/confirm", "POST", JSONObject().put("challengeId", challenge.id).put("code", code)).optString("approvalToken")
suspend fun Repository.twoFactorStatus(): JSONObject = api.obj("/security/2fa")
suspend fun Repository.twoFactorSetup(auth: JSONObject): JSONObject = api.obj("/security/2fa/setup", "POST", auth)
suspend fun Repository.twoFactorConfirm(auth: JSONObject, code: String): JSONObject = api.obj("/security/2fa/confirm", "POST", JSONObject(auth.toString()).put("code", code.trim()))
suspend fun Repository.twoFactorDisable(auth: JSONObject, code: String) { api.call("/security/2fa", "DELETE", JSONObject(auth.toString()).put("code", code.trim())) }

// ---------- группы и каналы (groups.js) ----------

suspend fun Repository.updateChatInfo(chat: String, title: String, about: String, avatar: String? = null) {
    val body = JSONObject().put("title", title.trim()).put("about", about.trim())
    if (avatar != null) body.put("avatar", avatar)
    api.call("/chats/${enc(chat)}", "PATCH", body)
    refreshChats()
}

data class MemberInfo(val user: User, val role: String, val tag: String, val rules: JSONObject)

suspend fun Repository.chatMembers(chat: String): List<MemberInfo> = (api.call("/chats/${enc(chat)}/members") as? JSONArray).objects().mapNotNull { o ->
    val u = User.parse(JSONObject(o.toString()).apply { put("id", o.optString("user_id", o.optString("id"))) }) ?: return@mapNotNull null
    MemberInfo(u, o.optString("role"), o.optString("tag"), runCatching { JSONObject(o.optString("rules", "{}")) }.getOrDefault(JSONObject()))
}

/** action: invite, remove, ban, unban, admin (enabled + permissions), transfer, tag, restrict. */
suspend fun Repository.memberAction(chat: String, user: String, action: String, extra: JSONObject.() -> Unit = {}) {
    api.call("/chats/${enc(chat)}/members", "PATCH", JSONObject().put("action", action).put("user", user).apply(extra))
    refreshChats()
}

suspend fun Repository.setDefaultPermissions(chat: String, perms: Map<String, Boolean>) {
    api.call("/chats/${enc(chat)}/members", "PATCH", JSONObject().put("action", "defaults").put("permissions", JSONObject(perms as Map<*, *>)))
}

suspend fun Repository.chatFeatures(chat: String, change: JSONObject): JSONObject = api.obj("/chats/${enc(chat)}/features", "PATCH", change)

/** Ссылка-приглашение в сообщество (только владелец), как на сайте: origin/#community=<id>&invite=<key>. */
suspend fun Repository.inviteLink(chat: String): String {
    val key = api.obj("/communities/${enc(chat)}/invite", "POST", JSONObject()).getString("invite")
    return api.origin + "/#community=" + chat + "&invite=" + key
}

suspend fun Repository.communityPreview(chat: String, invite: String): JSONObject = api.obj("/communities/${enc(chat)}?invite=${enc(invite)}")
suspend fun Repository.joinCommunity(chat: String, invite: String) { api.call("/communities/${enc(chat)}/join", "POST", JSONObject().put("invite", invite)); refreshChats() }

suspend fun Repository.audit(chat: String): List<JSONObject> = (api.call("/chats/${enc(chat)}/audit") as? JSONArray).objects()
suspend fun Repository.statistics(chat: String): JSONObject = api.obj("/statistics?chat=${enc(chat)}")
suspend fun Repository.report(target: String, reason: String) { api.call("/reports", "POST", JSONObject().put("target", target).put("reason", reason)) }

// ---------- отложенные публикации (social.js, VIP) ----------

suspend fun Repository.schedule(chat: String, text: String, due: Long) { api.call("/scheduled", "POST", JSONObject().put("chat", chat).put("body", text).put("due", due)) }
suspend fun Repository.scheduled(): List<JSONObject> = (api.call("/scheduled") as? JSONArray).objects()
suspend fun Repository.cancelScheduled(id: String) { api.call("/scheduled", "DELETE", JSONObject().put("id", id)) }

// ---------- комментарии и темы (chat-features.js) ----------

data class Comment(val id: String, val user: User, val body: String, val replyId: String?, val created: Long, val mine: Boolean, val canDelete: Boolean)

suspend fun Repository.comments(post: String): List<Comment> = (api.call("/messages/${enc(post)}/comments") as? JSONArray).objects().map { o ->
    Comment(o.optString("id"), User(o.optString("user_id"), o.optString("username").ifBlank { null }, o.optString("name"), o.optString("avatar").ifBlank { null }?.takeUnless { it == "null" }),
        o.optString("body"), o.optString("reply_id").ifBlank { null }?.takeUnless { it == "null" }, o.optLong("created"), o.optBoolean("mine"), o.optBoolean("canDelete"))
}
suspend fun Repository.addComment(post: String, text: String, reply: String? = null) { api.call("/messages/${enc(post)}/comments", "POST", JSONObject().put("body", text).apply { reply?.let { put("reply", it) } }) }
suspend fun Repository.deleteComment(id: String) { api.call("/comments/${enc(id)}", "DELETE") }

data class Topic(val id: String, val title: String, val icon: String, val closed: Boolean, val unread: Int, val last: String?)

suspend fun Repository.topics(chat: String): List<Topic> = (api.call("/chats/${enc(chat)}/topics") as? JSONArray).objects().map { o ->
    Topic(o.optString("id"), o.optString("title"), o.optString("icon").ifBlank { "💬" }, o.optInt("closed") == 1 || o.optBoolean("closed"), o.optInt("unread"),
        o.optJSONObject("last")?.let { Message.parse(it).preview })
}
suspend fun Repository.createTopic(chat: String, title: String, icon: String) { api.call("/chats/${enc(chat)}/topics", "POST", JSONObject().put("title", title).put("icon", icon)) }

/** Сообщения одной темы форума. */
suspend fun Repository.topicMessages(chat: String, topic: String): List<Message> =
    (api.call("/chats/${enc(chat)}/messages?topic=${enc(topic)}") as? JSONArray).objects().map { reveal(it) }

suspend fun Repository.sendToTopic(chat: String, topic: String, text: String): Message = postText(chat, text, JSONObject().put("topic", topic))

// ---------- кнопки ботов и мини-приложения (bot-buttons.js, miniapp.js) ----------

/** Нажатие callback-кнопки: бот может ответить всплывающим текстом. */
suspend fun Repository.pressButton(message: String, data: String): JSONObject = api.obj("/messages/${enc(message)}/callback", "POST", JSONObject().put("data", data))

data class MiniAppLaunch(val url: String, val initData: String, val queryId: String, val botName: String,
                         val botId: String = "", val username: String = "", val builtin: Boolean = false)

/** Запуск мини-приложения: кнопка под сообщением ([message], [url]), кнопка меню в чате ([chat]) или витрина (только [bot]). */
suspend fun Repository.launchMiniApp(bot: String, message: String? = null, url: String? = null, chat: String? = null): MiniAppLaunch {
    val body = JSONObject().put("bot", bot)
    message?.let { body.put("message", it) }; url?.let { body.put("url", it) }; chat?.let { body.put("chat", it) }
    val r = api.obj("/miniapps/launch", "POST", body)
    val raw = r.getString("url")
    val b = r.optJSONObject("bot")
    return MiniAppLaunch(if (raw.startsWith("/")) api.origin + raw else raw, r.optString("init_data"), r.optString("query_id"), b?.optString("name") ?: "Мини-приложение",
        b?.optString("id").orEmpty(), b?.optString("username").orEmpty(), r.optBoolean("builtin") || raw.startsWith("/miniapps/"))
}
suspend fun Repository.featuredMiniApps(): List<JSONObject> = api.arr("/miniapps/featured").let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }
suspend fun Repository.miniAppData(query: String, data: String) { api.call("/miniapps/data", "POST", JSONObject().put("query_id", query).put("data", data)) }
suspend fun Repository.miniAppStorage(query: String, payload: JSONObject): Any? = api.obj("/miniapps/storage", "POST", JSONObject(payload.toString()).put("query_id", query)).opt("result")

// ---------- превью ссылок (link-cards.js) ----------

data class LinkPreview(val url: String, val site: String, val title: String, val description: String, val image: String?, val large: Boolean)

private val previewCache = java.util.concurrent.ConcurrentHashMap<String, LinkPreview?>()
fun cachedPreview(url: String): LinkPreview? { loadPreviews(); return previewCache[url] }
fun hasCachedPreview(url: String): Boolean { loadPreviews(); return previewCache.containsKey(url) }

// Превью ссылок хранятся на телефоне между запусками: одна и та же ссылка не запрашивается заново.
private val previewFile by lazy { java.io.File(io.cipherion.app.CipherionApp.instance.cacheDir, "link-previews.json") }
@Volatile private var previewsLoaded = false
private fun loadPreviews() {
    if (previewsLoaded) return
    previewsLoaded = true
    runCatching {
        val o = JSONObject(previewFile.readText())
        for (k in o.keys()) { val v = o.optJSONObject(k); previewCache[k] = v?.let { LinkPreview(it.optString("url"), it.optString("site"), it.optString("title"), it.optString("description"), it.optString("image").ifBlank { null }, it.optBoolean("large")) } }
    }
}
private fun savePreviews() = runCatching {
    val o = JSONObject()
    previewCache.entries.toList().takeLast(400).forEach { (k, v) ->
        o.put(k, v?.let { JSONObject().put("url", it.url).put("site", it.site).put("title", it.title).put("description", it.description).put("image", it.image ?: "").put("large", it.large) } ?: JSONObject.NULL)
    }
    previewFile.writeText(o.toString())
}

suspend fun Repository.linkPreview(url: String): LinkPreview? {
    loadPreviews()
    if (previewCache.containsKey(url)) return previewCache[url]
    val p = try { api.obj("/link-preview?url=${enc(url)}") } catch (e: Exception) { return null } // сбой сети — не запоминаем
    val result = p.optJSONObject("preview")?.let { o ->
        LinkPreview(o.optString("url", url), o.optString("site"), o.optString("title"), o.optString("description"),
            o.optString("image").ifBlank { null }?.let { if (it.startsWith("/")) api.origin + it else it }, o.optBoolean("large"))
    }
    previewCache[url] = result
    kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { savePreviews() }
    return result
}

// ---------- AI в поле ввода (composer-ai.js) ----------

val RewriteActions = listOf("improve" to "Улучшить", "correct" to "Исправить ошибки", "rewrite" to "Перефразировать", "shorter" to "Сократить", "longer" to "Раскрыть",
    "formal" to "Формальнее", "friendly" to "Дружелюбнее", "funny" to "С юмором", "translate" to "Перевести", "continue" to "Продолжить")

suspend fun Repository.aiRewrite(text: String, action: String, language: String? = null): String {
    val body = JSONObject().put("text", text).put("action", action)
    language?.let { body.put("language", it) }
    val r = api.obj("/ai/rewrite", "POST", body)
    return r.optString("text").ifBlank { r.optString("result") }
}

/** Расшифровка голосового или кружка (нужно согласие и доступ AI к голосовым). */
suspend fun Repository.transcribe(m: Message): String {
    api.call("/messages/${enc(m.id)}/transcribe", "POST", JSONObject().put("consent", true))
    return api.obj("/messages/${enc(m.id)}").optString("transcript")
}

// ---------- истории (stories.js) ----------

suspend fun Repository.publishStory(kind: String, media: String?, caption: String, audience: String, design: JSONObject? = null, replies: Boolean = true) {
    val body = JSONObject().put("kind", kind).put("caption", caption).put("audience", audience).put("replies", replies)
    media?.let { body.put("media", it) }; design?.let { body.put("design", it) }
    api.call("/stories", "POST", body)
    runCatching { loadStories() }
}

suspend fun Repository.uploadMedia(out: Outgoing): String = media.upload(out.file, out.type, out.name, out.type.startsWith("image/")).getString("id")

suspend fun Repository.storyReply(story: String, text: String) { api.call("/stories/${enc(story)}/reply", "POST", JSONObject().put("body", text)) }
suspend fun Repository.storyReact(story: String, emoji: String) { api.call("/stories/${enc(story)}/reaction", "POST", JSONObject().put("reaction", emoji)) }
suspend fun Repository.storyDelete(story: String) { api.call("/stories/${enc(story)}", "DELETE"); runCatching { loadStories() } }
suspend fun Repository.storyViewers(story: String): JSONObject = api.obj("/stories/${enc(story)}/viewers")

// ---------- приглашения и достижения (growth.js) ----------

suspend fun Repository.growth(): JSONObject = api.obj("/growth/me")
suspend fun Repository.resetInvite(): JSONObject = api.obj("/growth/invite/reset", "POST", JSONObject())
suspend fun Repository.achievements(): List<JSONObject> = when (val r = api.call("/growth/achievements")) {
    is JSONArray -> r.objects()
    is JSONObject -> r.optJSONArray("items").objects().ifEmpty { r.optJSONArray("achievements").objects() }
    else -> emptyList()
}
suspend fun Repository.callLink(enable: Boolean): JSONObject = api.obj("/growth/call-link", if (enable) "POST" else "DELETE", JSONObject())

// ---------- GIF и избранные стикеры (sticker-panel.js) ----------

/** «GIF» на сайте — анимированные стикеры из открытых наборов. */
suspend fun Repository.gifs(): List<Sticker> = (api.call("/stickers/gifs") as? JSONArray).objects().mapNotNull { Sticker.parse(it, "sticker", it.optString("id")) }

suspend fun Repository.favoriteStickers(): List<Sticker> = (api.call("/stickers/favorites") as? JSONArray).objects().mapNotNull { Sticker.parse(it, "sticker", it.optString("id")) }
suspend fun Repository.toggleFavoriteSticker(id: String, on: Boolean) { api.call("/stickers/favorites", if (on) "POST" else "DELETE", JSONObject().put("id", id)) }

// ---------- профиль (profiles.js) ----------

private val profiles = java.util.concurrent.ConcurrentHashMap<String, Pair<Long, JSONObject>>()
/** Профиль открывают сразу два блока экрана: короткий кэш (2 мин) убирает повторный запрос. */
suspend fun Repository.profile(user: String): JSONObject {
    profiles[user]?.takeIf { System.currentTimeMillis() - it.first < 120_000 }?.let { return it.second }
    return api.obj("/profile?user=${enc(user)}").also { profiles[user] = System.currentTimeMillis() to it }
}
fun forgetProfile(user: String) { profiles.remove(user) }
suspend fun Repository.updateProfileDetails(change: JSONObject) { api.call("/profile/details", "PATCH", change) }

// ---------- геопозиция в реальном времени (location.js) ----------

private fun point(lat: Double, lng: Double, acc: Int) = JSONObject().put("lat", Math.round(lat * 1e6) / 1e6).put("lng", Math.round(lng * 1e6) / 1e6).put("acc", acc).toString()

/** Трансляция геопозиции: точка шифруется так же, как обычная геопозиция в зашифрованном чате. */
suspend fun Repository.sendLiveLocation(chat: String, lat: Double, lng: Double, acc: Int, seconds: Int): Message {
    return postText(chat, point(lat, lng, acc), JSONObject().put("live", seconds), kind = "location")
}
suspend fun Repository.updateLiveLocation(m: Message, lat: Double, lng: Double, acc: Int) {
    val text = point(lat, lng, acc)
    val envelope = if (m.encrypted) sealFor(m.chatId, JSONObject().put("b", text).put("t", System.currentTimeMillis())) else null
    api.call("/messages/${enc(m.id)}", "PATCH", if (envelope != null) JSONObject().put("e2e", envelope.toJson()) else JSONObject().put("body", text))
}
suspend fun Repository.stopLiveLocation(message: String) { api.call("/messages/${enc(message)}", "PATCH", JSONObject().put("stop", true)) }

/** Полная запись чата с сервера (настройки: ttl, slow_mode, forum, comments, permissions, reactions_enabled). */
suspend fun Repository.chatRaw(chat: String): JSONObject = (api.call("/chats?chat=${enc(chat)}") as? JSONArray)?.optJSONObject(0) ?: JSONObject()

// ---------- глобальный поиск (chat-tools.js /api/search) ----------

/**
 * Поиск по всем чатам: сервер ищет в открытом тексте, а зашифрованные сообщения он прочитать не может —
 * их приложение ищет среди уже расшифрованных на этом телефоне.
 */
suspend fun Repository.searchMessages(q: String, type: String): List<Message> {
    val server = runCatching {
        val a = api.arr("/search?type=$type&q=" + java.net.URLEncoder.encode(q, "UTF-8"))
        (0 until a.length()).map { reveal(a.getJSONObject(it)) }
    }.getOrDefault(emptyList())
    val needle = q.lowercase()
    val local = messages.value.values.flatten().filter { m ->
        !m.deleted && !m.locked && when (type) {
            "media" -> m.kind in setOf("photo", "video", "round") && (needle.isEmpty() || m.body.lowercase().contains(needle) || m.shownName.lowercase().contains(needle))
            "links" -> Regex("https?://|www\\.").containsMatchIn(m.body) && m.body.lowercase().contains(needle)
            else -> m.kind != "sticker" && needle.isNotEmpty() && m.body.lowercase().contains(needle)
        }
    }
    return (server + local).distinctBy { it.id }.sortedByDescending { it.created }.take(80)
}

// ---------- опросы: расписание, таймер, комментарии (server/polls.js) ----------

suspend fun Repository.schedulePoll(chat: String, question: String, poll: JSONObject, due: Long) {
    api.call("/polls/scheduled", "POST", JSONObject().put("chat", chat).put("question", question).put("poll", poll).put("due", due))
}

data class ScheduledPoll(val id: String, val question: String, val due: Long, val status: String)

suspend fun Repository.scheduledPolls(): List<ScheduledPoll> = (api.call("/polls/scheduled") as? JSONArray).objects().map {
    ScheduledPoll(it.optString("id"), it.optString("question"), it.optLong("due"), it.optString("status"))
}

suspend fun Repository.cancelScheduledPoll(id: String) { api.call("/polls/scheduled", "DELETE", JSONObject().put("id", id)) }

suspend fun Repository.pollDetails(id: String): JSONObject = api.obj("/polls/${enc(id)}")

suspend fun Repository.pollAction(id: String, action: String, body: JSONObject = JSONObject()): Any? = api.call("/polls/${enc(id)}/$action", "POST", body)

data class PollComment(val name: String, val body: String, val created: Long)

suspend fun Repository.pollComments(id: String): List<PollComment> = (api.call("/polls/${enc(id)}/comments") as? JSONArray).objects().map {
    PollComment(it.optString("name"), it.optString("body"), it.optLong("created"))
}

// ---------- сезоны: Хэллоуин и Новый год (server/halloween.js, server/newyear.js) ----------

suspend fun Repository.sendTreat(chat: String) {
    acceptSent(chat, api.call("/chats/${enc(chat)}/messages", "POST", JSONObject().put("kind", "treat").put("body", "").put("clientMessageId", java.util.UUID.randomUUID().toString())))
}

/** choice: treat или trick. Возвращает итог игры (result: emoji, text, kind). */
suspend fun Repository.playTreat(m: Message, choice: String): JSONObject? {
    api.call("/messages/${enc(m.id)}/treat", "POST", JSONObject().put("choice", choice))
    val played = api.obj("/messages/${enc(m.id)}")
    runCatching { reloadMessage(m.chatId, m.id) }
    return played.optJSONObject("game")?.optJSONObject("result")
}

suspend fun Repository.yearReview(): JSONObject = api.obj("/year-review")
