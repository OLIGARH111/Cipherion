package io.cipherion.app.data

import org.json.JSONArray
import org.json.JSONObject

data class User(
    val id: String,
    val username: String?,
    val name: String,
    val avatar: String?,
    val online: Boolean = false,
    val lastSeen: Long = 0,
    val verified: Boolean = false,
    val bot: Boolean = false,
    val bio: String? = null,
    val vip: Boolean = false,
    /** Значок VIP рядом с именем (✦ показывается словом VIP), null — нет VIP. */
    val vipBadge: String? = null,
    val isAdmin: Boolean = false,
) {
    companion object {
        fun parse(o: JSONObject?): User? = o?.let {
            User(
                id = it.optString("id"),
                username = it.optString("username").ifBlank { null }?.takeUnless { u -> u == "null" },
                name = it.optString("name").ifBlank { it.optString("username", "Без имени") },
                avatar = it.optString("avatar").ifBlank { null },
                online = it.optBoolean("online"),
                lastSeen = it.optLong("lastSeen"),
                verified = it.optBoolean("verified"),
                bot = it.optBoolean("bot"),
                vip = it.optBoolean("vip"),
                vipBadge = if (it.optBoolean("vip")) it.optString("vipBadge").ifBlank { null }?.takeUnless { b -> b == "null" } ?: "✦" else null,
                isAdmin = it.optBoolean("isAdmin"),
                bio = it.optString("bio").ifBlank { null }?.takeUnless { b -> b == "null" },
            )
        }
    }
}

data class Member(val user: User, val role: String, val readAt: Long)

enum class SendState { PENDING, SENT, FAILED }

data class Message(
    val id: String,
    val chatId: String,
    val userId: String,
    val author: User?,
    val kind: String,
    val body: String,
    val created: Long,
    val edited: Long = 0,
    val deleted: Boolean = false,
    val replyTo: String? = null,
    val forwarded: String? = null,
    val mediaId: String? = null,
    val mediaType: String? = null,
    val mediaName: String? = null,
    val encrypted: Boolean = false,
    val locked: Boolean = false,
    val reactions: List<Pair<String, Int>> = emptyList(),
    val myReaction: String? = null,
    val clientId: String? = null,
    val state: SendState = SendState.SENT,
    val raw: JSONObject? = null,
    /** Ключ и настоящие имя/тип зашифрованного вложения (приходят внутри шифртекста, как m.file на сайте). */
    val file: FileMeta? = null,
    val mediaSize: Long = 0,
    /** Волна голосового: 48 букв a–v. */
    val wave: String? = null,
    /** Файл на телефоне, пока вложение отправляется. */
    val localPath: String? = null,
    val localType: String? = null,
    val pinned: Boolean = false,
    val poll: Poll? = null,
    val sticker: Sticker? = null,
    /** До какого момента идёт трансляция геопозиции (live_until). */
    val liveUntil: Long = 0,
    /** Эффект отправки (confetti, hearts, fire, fireworks). */
    val effect: String? = null,
    /** Упомянутые участники — уходят на сервер вместе с новым сообщением. */
    val mentions: List<String> = emptyList(),
    /** Призрачное сообщение (Хэллоуин): исчезает через минуту после прочтения. */
    val ghost: Boolean = false,
    val ghostUntil: Long = 0,
) {
    val sealedMedia: Boolean get() = mediaType == SEALED_TYPE
    /** Имя и тип вложения для показа: у зашифрованного — из шифртекста. */
    val shownName: String get() = file?.name ?: mediaName ?: "Файл"
    val shownType: String get() = file?.type ?: localType ?: mediaType ?: "application/octet-stream"
    val shownSize: Long get() = file?.size ?: mediaSize

    val preview: String
        get() = when {
            deleted -> "Сообщение удалено"
            body.isNotBlank() && kind == "text" -> body
            kind == "photo" -> "🖼 Фото" + (if (body.isNotBlank()) " · $body" else "")
            kind == "video" -> "🎬 Видео" + (if (body.isNotBlank()) " · $body" else "")
            kind == "voice" -> "🎤 Голосовое сообщение"
            kind == "round" -> "📹 Видеосообщение"
            kind == "file" -> "📎 " + shownName
            kind == "sticker" -> sticker?.label?.let { "$it Стикер" } ?: "Стикер"
            poll?.checklist == true -> "☑️ " + body.ifBlank { "Чек-лист" }
            kind == "poll" -> "📊 " + body.ifBlank { "Опрос" }
            kind == "location" -> if (liveUntil > System.currentTimeMillis()) "📍 Геопозиция в реальном времени" else "📍 Геопозиция"
            kind == "treat" -> "🍬 Сладость или гадость?"
            else -> body
        }

    companion object {
        fun parse(o: JSONObject): Message {
            val media = o.optJSONObject("media")
            val reactions = mutableListOf<Pair<String, Int>>()
            when (val r = o.opt("reactions")) {
                is JSONObject -> r.keys().forEach { k -> reactions += k to r.optInt(k) }
                is JSONArray -> for (i in 0 until r.length()) r.optJSONObject(i)?.let { reactions += it.optString("emoji") to it.optInt("count", 1) }
            }
            return Message(
                id = o.optString("id"),
                chatId = o.optString("chat_id"),
                userId = o.optString("user_id"),
                author = User.parse(o.optJSONObject("author")),
                kind = o.optString("kind", "text").ifBlank { "text" },
                body = o.optString("body"),
                created = o.optLong("created"),
                edited = o.optLong("edited"),
                deleted = o.optBoolean("deleted") || o.optInt("deleted") == 1,
                replyTo = o.optString("reply_id").ifBlank { null }?.takeUnless { it == "null" },
                forwarded = o.optString("forwarded").ifBlank { null }?.takeUnless { it == "null" },
                mediaId = media?.optString("id"),
                mediaType = media?.optString("type"),
                mediaName = media?.optString("name"),
                encrypted = o.opt("e2e") is String || o.optBoolean("_enc"),
                locked = o.optBoolean("_locked"),
                reactions = reactions.filter { it.first.isNotBlank() },
                myReaction = o.optString("myReaction").ifBlank { null }?.takeUnless { it == "null" },
                clientId = o.optString("clientMessageId").ifBlank { null }?.takeUnless { it == "null" },
                raw = o,
                file = FileMeta.parse(o.optJSONObject("_file")),
                mediaSize = media?.optLong("size") ?: 0,
                wave = o.optString("wave").takeIf { Regex("^[a-v]{8,128}$").matches(it) },
                pinned = o.optBoolean("pinned") || o.optInt("pinned") == 1,
                poll = Poll.parse(o.optJSONObject("poll"), o.optJSONObject("_p")),
                sticker = Sticker.parse(o.optJSONObject("sticker"), o.optString("kind"), o.optString("body")),
                liveUntil = o.optLong("live_until"),
                effect = o.optString("effect").takeIf { it.isNotBlank() && it != "null" },
                ghost = o.optInt("ghost") == 1 || o.optBoolean("ghost"), ghostUntil = o.optLong("ghost_until"),
            )
        }
    }
}

data class Chat(
    val id: String,
    val kind: String,
    val title: String,
    val avatar: String?,
    val last: Message?,
    val unread: Int,
    val mentions: Int,
    val muted: Boolean,
    val canPost: Boolean,
    val created: Long,
    val members: List<Member>,
    val memberCount: Int,
    val draft: String?,
    val verified: Boolean,
    val vipBadge: String? = null,
    val canPin: Boolean = true,
    val canEdit: Boolean = true,
    val canDelete: Boolean = true,
    val myRole: String = "",
    val about: String = "",
    val protected: Boolean = false,
    val canShare: Boolean = true,
    /** Кнопка меню бота в личном чате (bot id, текст): открывает его мини-приложение. */
    val botMenu: Pair<String, String>? = null,
) {
    /** Защита контента (server/content-protection.js): нельзя копировать, пересылать, сохранять и снимать экран. */
    val restricted get() = protected && !canShare
    val owner get() = myRole == "owner"
    val staff get() = myRole == "owner" || myRole == "admin"
    val sortTime: Long get() = last?.created ?: created
    val isGroup get() = kind == "group"
    val isChannel get() = kind == "channel"

    fun peer(me: String): User? = if (kind == "direct") members.firstOrNull { it.user.id != me }?.user else null

    companion object {
        fun parse(o: JSONObject, me: String): Chat {
            val members = o.optJSONArray("members")?.let { a ->
                (0 until a.length()).mapNotNull { i ->
                    val m = a.optJSONObject(i) ?: return@mapNotNull null
                    val u = User.parse(m.apply { if (!has("id")) put("id", optString("user_id")) }) ?: return@mapNotNull null
                    Member(u.copy(id = m.optString("user_id", u.id)), m.optString("role"), m.optLong("read_at"))
                }
            } ?: emptyList()
            val kind = o.optString("kind")
            val peer = if (kind == "direct") members.firstOrNull { it.user.id != me }?.user else null
            return Chat(
                id = o.optString("id"),
                kind = kind,
                title = o.optString("title").ifBlank { peer?.name ?: "Чат" },
                avatar = (if (kind == "direct") peer?.avatar else o.optString("avatar").ifBlank { null }?.takeUnless { it == "null" }),
                last = o.optJSONObject("last")?.let { Message.parse(it) },
                unread = o.optInt("unread"),
                mentions = o.optInt("mentions"),
                muted = o.optBoolean("muted"),
                canPost = o.optBoolean("canPost", true),
                created = o.optLong("created"),
                members = members,
                memberCount = o.optInt("member_count", members.size),
                draft = o.opt("draft").let { d -> when (d) { is JSONObject -> d.optString("body"); is String -> d; else -> null } }?.ifBlank { null },
                verified = peer?.verified == true || o.optBoolean("verified"),
                vipBadge = peer?.vipBadge,
                canPin = o.optBoolean("canPin", true),
                canEdit = o.optBoolean("canEdit", true),
                canDelete = o.optBoolean("canDelete", true),
                myRole = members.firstOrNull { it.user.id == me }?.role ?: "",
                about = o.optString("about").takeUnless { it == "null" }.orEmpty(),
                protected = o.optInt("protect_content") == 1 && kind != "saved",
                botMenu = o.optJSONObject("botMenu")?.let { b -> b.optString("bot").takeIf { it.isNotBlank() }?.let { it to b.optString("text").ifBlank { "Открыть" } } },
                canShare = o.optBoolean("canShare", true),
            )
        }
    }
}

/** История (GET /api/stories). */
data class Story(
    val id: String, val author: User, val kind: String, val media: String?, val caption: String,
    val background: String, val color: String, val created: Long, val viewed: Boolean, val own: Boolean,
) {
    companion object {
        fun parse(o: JSONObject): Story? {
            val author = User.parse(o.optJSONObject("author")) ?: return null
            val d = o.optJSONObject("design") ?: JSONObject()
            return Story(o.optString("id"), author, o.optString("kind", "text"), o.optString("media").ifBlank { null }?.takeUnless { it == "null" },
                o.optString("caption"), d.optString("background", "#153d32"), d.optString("color", "#ffffff"), o.optLong("created"), o.optBoolean("viewed"), o.optBoolean("own"))
        }
    }
}

/** Сезонное событие в ленте историй (GET /api/stories/event). */
data class StoryEvent(val title: String, val emoji: String, val text: String)

const val SEALED_TYPE = "application/x-cipherion-sealed"

/** Метаданные зашифрованного файла, как в public/sealed-media.js: {k, iv, n, m, s}. */
data class FileMeta(val key: String, val iv: String, val name: String, val type: String, val size: Long) {
    fun toJson(): JSONObject = JSONObject().put("k", key).put("iv", iv).put("n", name).put("m", type).put("s", size)
    companion object {
        fun parse(o: JSONObject?): FileMeta? {
            if (o == null || o.optString("k").isBlank() || o.optString("iv").isBlank()) return null
            return FileMeta(o.optString("k"), o.optString("iv"), o.optString("n", "file").take(200), o.optString("m", "application/octet-stream").take(100), o.optLong("s"))
        }
    }
}

/** Координаты из тела сообщения kind=location: {"lat","lng","acc"} (как parseLocation на сайте). */
data class GeoPoint(val lat: Double, val lng: Double, val acc: Int) {
    companion object {
        fun parse(body: String): GeoPoint? = runCatching {
            val o = JSONObject(body)
            val lat = o.getDouble("lat"); val lng = o.getDouble("lng")
            if (lat.isNaN() || lng.isNaN() || lat !in -90.0..90.0 || lng !in -180.0..180.0) null else GeoPoint(lat, lng, o.optInt("acc"))
        }.getOrNull()
    }
}

/** Стикер: id в теле сообщения, картинка — poster или /api/stickers/<id>/file. */
data class Sticker(val id: String, val poster: String?, val label: String?, val url: String? = null, val animated: Boolean = false) {
    val path: String get() = poster ?: ("/api/stickers/" + java.net.URLEncoder.encode(id, "UTF-8") + "/file")
    /** Анимированный векторный стикер Cipherion (SVG с CSS-анимацией): играет в WebView. */
    val animatedSvg: String? get() = url?.takeIf { animated && it.endsWith(".svg") }
    companion object {
        fun parse(o: JSONObject?, kind: String, body: String): Sticker? {
            if (kind != "sticker") return null
            val id = o?.optString("id")?.ifBlank { null } ?: body.takeIf { Regex("^[a-zA-Z0-9_-]{1,100}$").matches(it) } ?: return null
            fun str(k: String) = o?.optString(k)?.ifBlank { null }?.takeUnless { it == "null" }
            return Sticker(id, str("poster"), str("label"), str("url"), o?.optBoolean("animated") == true)
        }
    }
}

/**
 * Опрос в том виде, в каком его отдаёт сервер (server/polls.js → view). В зашифрованном
 * чате варианты на сервере — номера «1», «2»…, а настоящие тексты лежат в шифртексте (p.o, p.d, p.x).
 */
data class Poll(
    val options: List<String>,
    val counts: Map<Int, Int>,
    val mine: List<Int>,
    val description: String,
    val explanation: String,
    val multiple: Boolean,
    val quiz: Boolean,
    val anonymous: Boolean,
    val closed: Boolean,
    val ends: Long,
    val resultsVisible: Boolean,
    val showCount: Boolean,
    val showPercent: Boolean,
    val total: Int?,
    val correct: Int?,
    val score: Int?,
    val checklist: Boolean,
    val shuffle: Boolean,
    /** Чек-лист: какие пункты отмечены и кем. */
    val done: Map<Int, String>,
) {
    val votes: Int get() = counts.values.sum()

    companion object {
        fun parse(o: JSONObject?, sealed: JSONObject?): Poll? {
            o ?: return null
            val base = sealed?.optJSONArray("o")?.let { a -> (0 until a.length()).map { a.optString(it).take(150) } }.orEmpty()
            val raw = o.optJSONArray("options") ?: JSONArray()
            val options = (0 until raw.length()).map { i ->
                val t = raw.optString(i)
                when {
                    i < base.size -> base[i]
                    t.startsWith("e1:") -> "🔒 Пункт зашифрован"
                    else -> t
                }
            }
            val counts = mutableMapOf<Int, Int>()
            o.optJSONArray("counts")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.let { counts[it.optInt("choice")] = it.optInt("n") } }
            val mine = o.optJSONArray("mine")?.let { a -> (0 until a.length()).map { a.optInt(it) } }.orEmpty()
            val done = mutableMapOf<Int, String>()
            o.optJSONArray("done")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.let { done[it.optInt("item")] = it.optString("name") } }
            fun intOrNull(k: String) = if (o.isNull(k) || !o.has(k)) null else o.optInt(k)
            return Poll(
                options = options, counts = counts, mine = mine,
                description = sealed?.optString("d")?.take(1000) ?: o.optString("description"),
                explanation = sealed?.optString("x")?.take(1000)?.takeIf { !o.isNull("explanation") } ?: o.optString("explanation").takeUnless { o.isNull("explanation") }.orEmpty(),
                multiple = o.optBoolean("multiple"), quiz = o.optBoolean("quiz"), anonymous = o.optBoolean("anonymous"),
                closed = o.optBoolean("closed"), ends = o.optLong("ends"), resultsVisible = o.optBoolean("resultsVisible", true),
                showCount = o.optBoolean("showCount", true), showPercent = o.optBoolean("showPercent", true),
                total = intOrNull("total"), correct = intOrNull("correct"), score = intOrNull("score"),
                checklist = o.optBoolean("checklist"), shuffle = o.optBoolean("shuffle"), done = done,
            )
        }
    }
}

/** Последнее сообщение для списка чатов и виджета: удалённое заменяется предыдущим из кэша (или ничем). */
fun Chat.visibleLast(cached: List<Message>?): Message? =
    last?.takeUnless { it.deleted } ?: cached?.lastOrNull { !it.deleted && it.state == SendState.SENT }
