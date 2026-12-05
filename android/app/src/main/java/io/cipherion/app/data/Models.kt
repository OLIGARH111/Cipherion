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
) {
    val preview: String
        get() = when {
            deleted -> "Сообщение удалено"
            body.isNotBlank() && kind == "text" -> body
            kind == "photo" -> "🖼 Фото" + (if (body.isNotBlank()) " · $body" else "")
            kind == "video" -> "🎬 Видео" + (if (body.isNotBlank()) " · $body" else "")
            kind == "voice" -> "🎤 Голосовое сообщение"
            kind == "round" -> "📹 Видеосообщение"
            kind == "file" -> "📎 " + (mediaName ?: "Файл")
            kind == "sticker" -> "Стикер"
            kind == "poll" -> "📊 Опрос"
            kind == "location" -> "📍 Геопозиция"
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
) {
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
                verified = peer?.verified == true,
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
