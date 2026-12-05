package io.cipherion.app.ui

import android.content.Context
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Comment
import io.cipherion.app.data.Message
import io.cipherion.app.data.Topic
import io.cipherion.app.data.addComment
import io.cipherion.app.data.communityPreview
import io.cipherion.app.data.joinCommunity
import io.cipherion.app.data.profile
import io.cipherion.app.data.comments
import io.cipherion.app.data.createTopic
import io.cipherion.app.data.deleteComment
import io.cipherion.app.data.sendToTopic
import io.cipherion.app.data.topicMessages
import io.cipherion.app.data.topics
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/*
 * Дополнительные экраны чата: темы форума (chat-features.js), комментарии к публикациям канала
 * (comments.js), обои для отдельного чата (wallpapers.js) и экспорт переписки (chat-export.js).
 */

@Composable
private fun SimpleHeader(title: String, sub: String? = null, onBack: () -> Unit, action: (@Composable () -> Unit)? = null) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(42.dp).glass(CircleShape, c).clickable(onClick = onBack), contentAlignment = Alignment.Center) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = c.text) }
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(title, color = c.text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            sub?.let { Text(it, color = c.muted, fontSize = 12.sp) }
        }
        action?.invoke()
    }
}

@Composable
private fun SimpleComposer(placeholder: String, enabled: Boolean = true, onSend: (String) -> Unit) {
    val c = LocalCipher.current
    var field by remember { mutableStateOf(androidx.compose.ui.text.input.TextFieldValue("")) }
    val text = field.text
    if (!enabled) {
        Box(Modifier.fillMaxWidth().navigationBarsPadding().padding(8.dp).height(48.dp).glass(RoundedCornerShape(24.dp), c), contentAlignment = Alignment.Center) {
            Text("Отправка недоступна", color = c.muted, fontSize = 14.sp)
        }
        return
    }
    Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(8.dp)) {
    // Панель форматирования при выделении — та же, что в основном поле ввода.
    val sel = field.selection
    if (!sel.collapsed) FormatBar { mark ->
        val a = minOf(sel.start, sel.end); val b = maxOf(sel.start, sel.end)
        field = androidx.compose.ui.text.input.TextFieldValue(text.substring(0, a) + mark + text.substring(a, b) + mark + text.substring(b), androidx.compose.ui.text.TextRange(b + mark.length * 2))
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
        Box(Modifier.weight(1f).heightIn(min = 48.dp).glass(RoundedCornerShape(24.dp), c).padding(horizontal = 16.dp, vertical = 13.dp)) {
            if (text.isEmpty()) Text(placeholder, color = c.muted, fontSize = 16.sp)
            BasicTextField(field, { field = it }, textStyle = TextStyle(color = c.text, fontSize = 16.sp), cursorBrush = SolidColor(c.accent), maxLines = 5, modifier = Modifier.fillMaxWidth())
        }
        Box(Modifier.padding(start = 6.dp).size(48.dp).clip(CircleShape).background(if (text.isNotBlank()) c.accent else c.text.copy(alpha = .08f))
            .clickable(enabled = text.isNotBlank()) { onSend(text.trim()); field = androidx.compose.ui.text.input.TextFieldValue("") }, contentAlignment = Alignment.Center) {
            Icon(Icons.Default.ArrowUpward, "Отправить", tint = if (text.isNotBlank()) c.onAccent else c.muted)
        }
    }
    }
}

// ---------- темы ----------

@Composable
fun TopicsScreen(chat: Chat, onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<Topic>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var open by remember { mutableStateOf<Topic?>(null) }
    var creating by remember { mutableStateOf(false) }
    suspend fun load() { runCatching { list = repo.topics(chat.id) }.onFailure { error = humanError(it) } }
    LaunchedEffect(chat.id) { load() }
    open?.let { t -> TopicChat(chat, t) { open = null; scope.launch { load() } }; return }
    BackHandler(onBack = onClose)
    Column(Modifier.fillMaxSize().ambient(c)) {
        SimpleHeader("Темы", chat.title, onClose) {
            Box(Modifier.size(42.dp).glass(CircleShape, c).clickable { creating = true }, contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Add, "Новая тема", tint = c.text) }
        }
        val l = list
        if (l == null) LoadingBox(error) { error = null; scope.launch { load() } }
        else LazyColumn(contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)) {
            items(l, key = { it.id }) { t ->
                Row(Modifier.padding(vertical = 4.dp).fillMaxWidth().glass(RoundedCornerShape(18.dp), c, shadow = false).clickable { open = t }.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(t.icon, fontSize = 26.sp)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(t.title + if (t.closed) " · закрыта" else "", color = c.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(t.last ?: "Сообщений пока нет", color = c.muted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    if (t.unread > 0) Text(t.unread.toString(), color = c.badgeText, fontSize = 12.sp, fontWeight = FontWeight.Bold,
                        modifier = Modifier.clip(RoundedCornerShape(50)).background(c.accent).padding(horizontal = 8.dp, vertical = 2.dp))
                }
            }
        }
    }
    if (creating) {
        var title by remember { mutableStateOf("") }
        var icon by remember { mutableStateOf("💬") }
        AlertDialog(onDismissRequest = { creating = false }, containerColor = MenuBg, title = { Text("Новая тема", color = c.text) },
            text = {
                Column {
                    InputField("Название", title, { title = it.take(80) })
                    @OptIn(ExperimentalLayoutApi::class)
                    FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("💬", "📢", "💡", "🎮", "📚", "🎵", "🛠️", "❓").forEach { e -> Chip(e, icon == e) { icon = e } }
                    }
                }
            },
            confirmButton = { TextButton({ creating = false; scope.act(context) { repo.createTopic(chat.id, title.trim(), icon); load() } }, enabled = title.isNotBlank()) { Text("Создать", color = c.accent) } },
            dismissButton = { TextButton({ creating = false }) { Text("Отмена", color = c.muted) } })
    }
}

@Composable
private fun TopicChat(chat: Chat, topic: Topic, onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<Message>>(emptyList()) }
    var loaded by remember { mutableStateOf(false) }
    val state = rememberLazyListState()
    val me = repo.me?.id
    suspend fun load() { runCatching { list = repo.topicMessages(chat.id, topic.id) }.onFailure { toastText(context, humanError(it)) }; loaded = true }
    LaunchedEffect(topic.id) { load() }
    val events by repo.messages.collectAsState()
    LaunchedEffect(events[chat.id]?.lastOrNull()?.id) { if (loaded) load() }
    BackHandler(onBack = onClose)
    Column(Modifier.fillMaxSize().ambient(c).imePadding()) {
        SimpleHeader(topic.icon + " " + topic.title, chat.title, onClose)
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = state, reverseLayout = true, contentPadding = PaddingValues(12.dp)) {
            items(list.asReversed(), key = { it.id }) { m -> SimpleBubble(m.author?.name ?: "", m.body.ifBlank { m.preview }, m.created, m.userId == me) }
        }
        if (loaded && list.isEmpty()) Text("В теме пока нет сообщений", color = c.muted, modifier = Modifier.padding(16.dp).align(Alignment.CenterHorizontally))
        SimpleComposer("Сообщение в тему", enabled = !topic.closed || chat.staff) { text ->
            scope.act(context) { list = list + repo.sendToTopic(chat.id, topic.id, text) }
        }
    }
}

@Composable
private fun SimpleBubble(author: String, text: String, created: Long, mine: Boolean, onLong: (() -> Unit)? = null) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
        Column(Modifier.widthIn(max = 300.dp).clip(RoundedCornerShape(18.dp))
            .background(if (mine) c.outTop else c.glass).then(if (onLong != null) Modifier.clickable(onClick = onLong) else Modifier).padding(horizontal = 12.dp, vertical = 7.dp)) {
            if (!mine) Text(author, color = ToneColors[tone(author)], fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            RichText(text, color = if (mine) c.outText else c.text, fontSize = LocalMessageFont.current)
            Text(time(created), color = if (mine) c.metaOut else c.metaIn, fontSize = 11.sp, modifier = Modifier.align(Alignment.End))
        }
    }
}

// ---------- комментарии к публикации ----------

@Composable
fun CommentsScreen(post: Message, chat: Chat, onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<Comment>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var removing by remember { mutableStateOf<Comment?>(null) }
    suspend fun load() { runCatching { list = repo.comments(post.id) }.onFailure { error = humanError(it) } }
    LaunchedEffect(post.id) { load() }
    BackHandler(onBack = onClose)
    Column(Modifier.fillMaxSize().ambient(c).imePadding()) {
        SimpleHeader("Комментарии", chat.title, onClose)
        val l = list
        if (l == null) { Box(Modifier.weight(1f)) { LoadingBox(error) { error = null; scope.launch { load() } } } }
        else LazyColumn(Modifier.weight(1f).fillMaxWidth(), reverseLayout = true, contentPadding = PaddingValues(12.dp)) {
            items(l.asReversed(), key = { it.id }) { cm -> SimpleBubble(cm.user.name, cm.body, cm.created, cm.mine, onLong = if (cm.canDelete) ({ removing = cm }) else null) }
            item {
                Column(Modifier.padding(bottom = 10.dp).fillMaxWidth().glass(RoundedCornerShape(18.dp), c, shadow = false).padding(14.dp)) {
                    Text("Публикация", color = c.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    RichText(post.body.ifBlank { post.preview }, color = c.text, fontSize = 15)
                    if (l.isEmpty()) Text("Комментариев пока нет — будьте первым", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                }
            }
        }
        SimpleComposer("Комментарий") { text -> scope.act(context) { repo.addComment(post.id, text); load() } }
    }
    removing?.let { cm ->
        AlertDialog(onDismissRequest = { removing = null }, containerColor = MenuBg, title = { Text("Удалить комментарий?", color = c.text) },
            confirmButton = { TextButton({ removing = null; scope.act(context) { repo.deleteComment(cm.id); load() } }) { Text("Удалить", color = c.danger) } },
            dismissButton = { TextButton({ removing = null }) { Text("Отмена", color = c.muted) } })
    }
}

// ---------- обои отдельного чата ----------

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChatWallpaperDialog(chat: Chat, onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val settings by CipherionApp.repo.settings.collectAsState()
    val current = settings.optJSONObject("chatWallpapers")?.optJSONObject(chat.id)
    fun set(value: JSONObject?) = scope.act(context) {
        CipherionApp.repo.updateSettings { s ->
            val map = s.optJSONObject("chatWallpapers") ?: JSONObject()
            if (value == null) map.remove(chat.id) else map.put(chat.id, value)
            s.put("chatWallpapers", map)
        }
    }
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, title = { Text("Обои для «${chat.title}»", color = c.text) },
        text = {
            Column {
                Text("Видны только вам. Остальные чаты — с общими обоями из настроек.", color = c.muted, fontSize = 13.sp)
                FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    (SystemWallpapers.map { "preset" to it } + LiveWallpapers.map { "live" to it }).forEach { (kind, w) ->
                        val value = JSONObject().put("kind", kind).put("id", w.id)
                        val selected = current?.optString("kind") == kind && current.optString("id") == w.id
                        Box(Modifier.size(56.dp, 80.dp).clip(RoundedCornerShape(12.dp)).wallpaperFill(wallpaperColors(value, c) ?: listOf(c.bg, c.bg, c.accent, c.accent))
                            .then(if (selected) Modifier.background(Color.White.copy(alpha = .18f)) else Modifier).clickable { set(value) }, contentAlignment = Alignment.BottomCenter) {
                            if (selected) Text("✓", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 6.dp))
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClose) { Text("Готово", color = c.accent) } },
        dismissButton = { TextButton({ set(null) }) { Text("Как в остальных", color = c.muted) } })
}

// ---------- экспорт переписки ----------

/** Сохраняет переписку в текстовый файл (уже расшифрованную на телефоне) и предлагает поделиться. */
suspend fun exportChat(context: Context, chat: Chat, limitPages: Int = 100) {
    val repo = CipherionApp.repo
    if (repo.messages.value[chat.id].isNullOrEmpty()) runCatching { repo.loadMessages(chat.id) }
    var pages = 0
    while (pages < limitPages && repo.hasOlder.value[chat.id] == true) { if (runCatching { repo.loadOlder(chat.id) }.isFailure) break; pages++ }
    val list = repo.messages.value[chat.id].orEmpty().filter { !it.deleted }
    val fmt = SimpleDateFormat("dd.MM.yyyy HH:mm", Locale("ru"))
    val text = buildString {
        append("Cipherion — ").append(chat.title).append('\n')
        append("Экспорт: ").append(fmt.format(Date())).append(" · сообщений: ").append(list.size).append("\n\n")
        list.forEach { m ->
            append('[').append(fmt.format(Date(m.created))).append("] ").append(m.author?.name ?: "—").append(": ")
            append(if (m.kind == "text") m.body else m.preview).append('\n')
        }
    }
    val file = withContext(Dispatchers.IO) {
        repo.media.fileFor("Cipherion-" + chat.title.replace(Regex("[^\\p{L}\\p{N}_ -]"), "").take(40).ifBlank { "chat" } + ".txt").apply { writeText(text) }
    }
    val uri = androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".files", file)
    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_STREAM, uri)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Экспорт переписки"))
}

// ---------- вступление по ссылке-приглашению (app.js → #community=…&invite=…) ----------

/** Ссылка-приглашение, открытая в приложении: показываем сообщество и предлагаем вступить. */
internal var pendingInvite by mutableStateOf<Pair<String, String>?>(null)

@Composable
fun JoinCommunityDialog(id: String, invite: String, onDone: (String?) -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var info by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(id) { runCatching { info = CipherionApp.repo.communityPreview(id, invite) }.onFailure { error = humanError(it) } }
    AlertDialog(onDismissRequest = { onDone(null) }, containerColor = MenuBg,
        title = { Text(info?.optString("title") ?: "Приглашение", color = c.text) },
        text = {
            val i = info
            Text(when {
                error != null -> error!!
                i == null -> "Загрузка…"
                i.optBoolean("subscribed") -> "Вы уже состоите в этом сообществе."
                else -> (if (i.optString("kind") == "channel") "Канал" else "Группа") + " · " + members(i.optInt("count"), i.optString("kind") == "channel")
            }, color = c.muted)
        },
        confirmButton = {
            TextButton({
                val i = info ?: return@TextButton
                if (i.optBoolean("subscribed")) onDone(id)
                else scope.act(context) { CipherionApp.repo.joinCommunity(id, invite); onDone(id) }
            }, enabled = info != null) { Text(if (info?.optBoolean("subscribed") == true) "Открыть" else "Вступить", color = c.accent, fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = { TextButton({ onDone(null) }) { Text("Отмена", color = c.muted) } })
}

// ---------- расширенный профиль собеседника (profiles.js → /profile?user=) ----------

@Composable
fun PeerProfileCard(userId: String, onPhoto: (String) -> Unit = {}) {
    val c = LocalCipher.current
    val context = LocalContext.current
    var p by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(userId) { p = runCatching { CipherionApp.repo.profile(userId) }.getOrNull() }
    val d = p ?: return
    val prof = d.optJSONObject("profile") ?: JSONObject()
    val rows = buildList {
        prof.optString("status").takeIf { it.isNotBlank() }?.let { add("Статус" to it) }
        prof.optString("description").takeIf { it.isNotBlank() }?.let { add("О себе" to it) }
        d.optString("pinned").takeIf { it.isNotBlank() }?.let { add("Закреплено" to it) }
        d.optString("surname").takeIf { it.isNotBlank() }?.let { add("Фамилия" to it) }
        d.optString("email").takeIf { it.isNotBlank() }?.let { add("Почта" to it) }
        d.optString("birthday").takeIf { it.isNotBlank() && it != "null" }?.let { add("День рождения" to it) }
    }
    val links = prof.optJSONArray("links")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
    val gallery = prof.optJSONArray("gallery")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
    val shared = d.optJSONArray("shared")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()
    if (rows.isEmpty() && links.isEmpty() && gallery.isEmpty() && shared.isEmpty()) return
    Column(Modifier.padding(horizontal = 16.dp).fillMaxWidth().glass(RoundedCornerShape(20.dp), c, shadow = false).padding(vertical = 8.dp)) {
        rows.forEach { (label, value) ->
            Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 6.dp)) {
                RichText(value, c.text, 15)
                Text(label, color = c.muted, fontSize = 12.sp)
            }
        }
        links.forEach { url ->
            Text(url, color = c.accent, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.fillMaxWidth()
                .clickable { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url))) } }.padding(horizontal = 18.dp, vertical = 8.dp))
        }
        if (gallery.isNotEmpty()) androidx.compose.foundation.lazy.LazyRow(contentPadding = PaddingValues(horizontal = 14.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 6.dp)) {
            items(gallery) { id ->
                coil.compose.AsyncImage(CipherionApp.repo.api.mediaUrl(id), null, imageLoader = CipherionApp.images, contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                    modifier = Modifier.size(96.dp).clip(RoundedCornerShape(12.dp)).clickable { onPhoto(id) })
            }
        }
        if (shared.isNotEmpty()) {
            Text("Общие группы и каналы", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(start = 18.dp, top = 8.dp))
            shared.forEach { s ->
                Text((if (s.optString("kind") == "channel") "📢 " else "👥 ") + s.optString("title"), color = c.text, fontSize = 14.sp, modifier = Modifier.fillMaxWidth()
                    .clickable { pendingOpenChat = s.optString("id") }.padding(horizontal = 18.dp, vertical = 7.dp))
            }
        }
    }
}
