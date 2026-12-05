package io.cipherion.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Wallpaper
import androidx.compose.material.icons.outlined.FileDownload
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Flag
import io.cipherion.app.data.chatRaw
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBackIos
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.GraphicEq
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.CleaningServices
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.profile
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Message
import io.cipherion.app.data.User
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

val MenuBg: Color @androidx.compose.runtime.Composable @androidx.compose.runtime.ReadOnlyComposable get() = LocalCipher.current.let { if (it.light) Color(0xF7FFFFFF) else mix(it.bg, Color.White, .05f).copy(alpha = .95f) }

/** Пункт меню (menuItem на сайте): значок, подпись, красный для опасных действий. */
data class MenuAction(val icon: ImageVector, val label: String, val danger: Boolean = false, val run: () -> Unit)

/** Стеклянное контекстное меню (.ctx-menu / popover). */
@Composable
fun GlassMenu(expanded: Boolean, onDismiss: () -> Unit, actions: List<MenuAction>, offset: DpOffset = DpOffset.Zero, header: @Composable (() -> Unit)? = null) {
    val c = LocalCipher.current
    DropdownMenu(expanded, onDismiss, offset = offset, containerColor = MenuBg, shape = RoundedCornerShape(18.dp),
        modifier = Modifier.border(1.dp, c.hairline, RoundedCornerShape(18.dp))) {
        header?.invoke()
        actions.forEach { a ->
            Row(Modifier.width(250.dp).clickable { onDismiss(); a.run() }.padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(a.icon, null, tint = if (a.danger) c.danger else c.muted, modifier = Modifier.size(20.dp))
                Text(a.label, color = if (a.danger) c.danger else c.text, fontSize = 15.sp, modifier = Modifier.padding(start = 14.dp))
            }
        }
    }
}

/** Пункты меню чата — тот же набор, что chatMenu()/контекстное меню списка на сайте. */
@Composable
fun chatActions(chat: Chat, onDone: (String) -> Unit, onConfirm: (ChatConfirm) -> Unit, onMute: () -> Unit, includeOpen: (() -> Unit)? = null): List<MenuAction> {
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val settings by repo.settings.collectAsState()
    val pinned = settings.optJSONArray("pins")?.let { a -> (0 until a.length()).any { a.optString(it) == chat.id } } == true
    return buildList {
        includeOpen?.let { add(MenuAction(Icons.Outlined.Search, "Открыть", run = it)) }
        add(MenuAction(Icons.Outlined.PushPin, if (pinned) "Открепить" else "Закрепить") {
            scope.launch { runCatching { repo.togglePin(chat.id) }.onSuccess { onDone(if (it) "Чат закреплён" else "Чат откреплён") }.onFailure { onDone(humanError(it)) } }
        })
        if (chat.kind != "saved") add(MenuAction(if (chat.muted) Icons.Outlined.Notifications else Icons.Outlined.NotificationsOff, if (chat.muted) "Включить звук" else "Уведомления…", run = onMute))
        if (chat.unread > 0 && chat.last != null) add(MenuAction(Icons.Outlined.DoneAll, "Отметить прочитанным") { scope.launch { repo.markChatRead(chat) } })
        add(MenuAction(Icons.Outlined.CleaningServices, "Очистить историю") { onConfirm(ChatConfirm.Clear) })
        when {
            chat.kind == "direct" || chat.kind == "saved" -> add(MenuAction(Icons.Outlined.Delete, "Удалить чат", danger = true) { onConfirm(ChatConfirm.Delete) })
            chat.owner -> add(MenuAction(Icons.Outlined.Delete, if (chat.isChannel) "Удалить канал…" else "Удалить группу…", danger = true) { onConfirm(ChatConfirm.Manage) })
            else -> add(MenuAction(Icons.AutoMirrored.Outlined.Logout, if (chat.isChannel) "Покинуть канал" else "Покинуть группу", danger = true) { onConfirm(ChatConfirm.Leave) })
        }
        if (chat.kind == "direct") add(MenuAction(Icons.Outlined.Block, "Заблокировать собеседника", danger = true) { onConfirm(ChatConfirm.Block) })
    }
}

enum class ChatConfirm { Clear, Delete, Leave, Block, Manage }

/** Подтверждения (historyDialog и confirm() на сайте) и выбор срока «без звука». */
@Composable
fun ChatDialogs(chat: Chat, confirm: ChatConfirm?, mute: Boolean, onClose: () -> Unit, onToast: (String) -> Unit, onGone: () -> Unit = {}) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    if (mute) {
        if (chat.muted) LaunchedEffect(Unit) { runCatching { repo.mute(chat.id, "off") }.onSuccess { onToast("Уведомления включены") }; onClose() }
        else AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, title = { Text("Уведомления: ${chat.title}", color = c.text) }, confirmButton = {},
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("hour" to "На 1 час", "hours8" to "На 8 часов", "day" to "На 1 день", "week" to "На 1 неделю", "forever" to "Навсегда").forEach { (k, v) ->
                        Text(v, color = c.text, fontSize = 15.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(50)).border(1.dp, c.text.copy(alpha = .09f), RoundedCornerShape(50))
                            .clickable { onClose(); scope.launch { runCatching { repo.mute(chat.id, k) }.onSuccess { onToast("Уведомления выключены") }.onFailure { onToast(humanError(it)) } } }.padding(12.dp))
                    }
                }
            })
    }
    if (confirm == null) return
    var both by remember { mutableStateOf(false) }
    val title = when (confirm) { ChatConfirm.Clear -> "Очистить историю"; ChatConfirm.Delete -> "Удалить чат"; ChatConfirm.Leave -> if (chat.isChannel) "Покинуть канал" else "Покинуть группу"; ChatConfirm.Block -> "Заблокировать"; ChatConfirm.Manage -> if (chat.isChannel) "Удалить канал" else "Удалить группу" }
    val text = when (confirm) {
        ChatConfirm.Clear -> "Очистить историю" + (if (chat.kind == "saved") " «Избранного»" else " чата «${chat.title}»") + "? Это действие нельзя отменить."
        ChatConfirm.Delete -> if (chat.kind == "saved") "Удалить «Избранное»? Все сохранённые сообщения исчезнут из этого списка." else "Удалить чат с ${chat.title}?"
        ChatConfirm.Leave -> "Покинуть «${chat.title}»?"
        ChatConfirm.Block -> "Заблокировать пользователя? Он не сможет отправлять вам сообщения и звонить."
        ChatConfirm.Manage -> "Удалить ${if (chat.isChannel) "канал" else "группу"} «${chat.title}»? Это действие нельзя отменить."
    }
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, title = { Text(title, color = c.text) },
        text = {
            Column {
                Text(text, color = c.text, fontSize = 15.sp)
                if (confirm == ChatConfirm.Clear && (chat.isGroup || chat.isChannel)) Text("Сообщения исчезнут только у вас, у остальных участников история сохранится.", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                if ((confirm == ChatConfirm.Clear || confirm == ChatConfirm.Delete) && chat.kind == "direct") Row(Modifier.padding(top = 10.dp).clickable { both = !both }, verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(both, { both = it }, colors = CheckboxDefaults.colors(checkedColor = c.accent, checkmarkColor = c.onAccent))
                    Text("Также удалить у собеседника", color = c.text, fontSize = 14.sp)
                }
            }
        },
        dismissButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } },
        confirmButton = {
            TextButton({
                onClose()
                scope.launch {
                    runCatching {
                        when (confirm) {
                            ChatConfirm.Clear -> { repo.clearHistory(chat.id, both); "История очищена" }
                            ChatConfirm.Delete -> { repo.deleteChat(chat.id, both); onGone(); "Чат удалён" }
                            ChatConfirm.Leave -> { repo.leave(chat.id); onGone(); "Вы покинули чат" }
                            ChatConfirm.Block -> { chat.peer(repo.me?.id ?: "")?.let { repo.block(it.id) }; "Пользователь заблокирован" }
                            ChatConfirm.Manage -> { repo.deleteCommunity(chat.id); onGone(); if (chat.isChannel) "Канал удалён" else "Группа удалена" }
                        }
                    }.onSuccess { if (it.isNotEmpty()) onToast(it) }.onFailure { onToast(humanError(it)) }
                }
            }) { Text(when (confirm) { ChatConfirm.Clear -> "Очистить"; ChatConfirm.Delete -> "Удалить"; ChatConfirm.Leave -> "Покинуть"; ChatConfirm.Manage -> "Удалить"; else -> "Заблокировать" }, color = c.danger, fontWeight = FontWeight.SemiBold) }
        })
}

/** Выбор чата для пересылки (forwardMessages на сайте): поиск, «Избранное» первым. */
@Composable
fun ForwardPicker(messages: List<Message>, onClose: () -> Unit, onDone: (String) -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val chats by repo.chats.collectAsState()
    val scope = rememberCoroutineScope()
    var q by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val list = chats.filter { !it.isChannel || it.canPost }.sortedByDescending { it.kind == "saved" }.filter { q.isBlank() || it.title.contains(q.trim(), true) }
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, confirmButton = {}, dismissButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } },
        title = { Text(if (messages.size > 1) "Переслать ${messages.size} сообщ." else "Переслать", color = c.text) },
        text = {
            Column {
                SearchField(q, { q = it }, "Поиск чата")
                LazyColumn(Modifier.heightIn(max = 380.dp).padding(top = 8.dp)) {
                    if (chats.none { it.kind == "saved" } && q.isBlank()) item { ForwardRow("Избранное", null, true) { send(scope, repo, messages, null, onDone, onClose) { busy = it } } }
                    items(list, key = { it.id }) { ch -> ForwardRow(ch.title, ch.avatar, ch.kind == "saved") { if (!busy) send(scope, repo, messages, ch.id, onDone, onClose) { busy = it } } }
                }
            }
        })
}

private fun send(scope: kotlinx.coroutines.CoroutineScope, repo: io.cipherion.app.data.Repository, messages: List<Message>, target: String?, onDone: (String) -> Unit, onClose: () -> Unit, busy: (Boolean) -> Unit) {
    busy(true)
    scope.launch {
        runCatching { val to = target ?: repo.savedChat(); messages.forEach { repo.forward(it, to) } }
            .onSuccess { onDone(if (messages.size > 1) "Сообщения пересланы" else "Сообщение переслано") }.onFailure { onDone(humanError(it)) }
        busy(false); onClose()
    }
}

@Composable
private fun ForwardRow(title: String, avatar: String?, saved: Boolean, onClick: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable(onClick = onClick).padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Avatar(title, avatar, 42.dp, saved = saved)
        Text(title, color = c.text, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 12.dp))
    }
}

@Composable
fun SearchField(value: String, onChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier) {
    val c = LocalCipher.current
    Row(modifier.fillMaxWidth().height(44.dp).clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .06f)).border(1.dp, c.line, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Outlined.Search, null, tint = c.muted, modifier = Modifier.size(18.dp))
        Box(Modifier.weight(1f).padding(start = 10.dp)) {
            if (value.isEmpty()) Text(placeholder, color = c.muted, fontSize = 14.sp)
            BasicTextField(value, onChange, singleLine = true, textStyle = TextStyle(color = c.text, fontSize = 14.sp), cursorBrush = SolidColor(c.accent), modifier = Modifier.fillMaxWidth())
        }
    }
}

/** Новая группа или канал: название и участники (create-chat.js). */
@Composable
fun NewCommunityScreen(kind: String, onClose: () -> Unit, onCreated: (String) -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var title by remember { mutableStateOf("") }
    var q by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<List<User>>(emptyList()) }
    val chosen = remember { mutableStateListOf<User>() }
    var busy by remember { mutableStateOf(false) }
    BackHandler(onBack = onClose)
    LaunchedEffect(q) { if (q.trim().length < 2) { found = emptyList(); return@LaunchedEffect }; delay(300); found = runCatching { repo.searchUsers(q.trim()) }.getOrDefault(emptyList()) }
    val contacts = remember(repo.chats.value) { repo.chats.value.mapNotNull { it.peer(repo.me?.id ?: "") }.filter { !it.bot }.distinctBy { it.id } }
    val people = if (q.trim().length >= 2) found else contacts
    Column(Modifier.fillMaxSize().ambient(c).statusBarsPadding().imePadding()) {
        Row(Modifier.padding(8.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(48.dp).glass(CircleShape, c).clickable(onClick = onClose), contentAlignment = Alignment.Center) { Icon(Icons.AutoMirrored.Outlined.ArrowBackIos, "Назад", tint = c.text, modifier = Modifier.padding(start = 6.dp).size(20.dp)) }
            Text(if (kind == "channel") "Новый канал" else "Новая группа", color = c.text, fontSize = 20.sp, fontWeight = FontWeight(650), modifier = Modifier.padding(start = 14.dp).weight(1f))
        }
        Column(Modifier.padding(horizontal = 16.dp)) {
            Row(Modifier.fillMaxWidth().glass(RoundedCornerShape(20.dp), c, shadow = false).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(56.dp).clip(CircleShape).background(c.accent.copy(alpha = .15f)), contentAlignment = Alignment.Center) {
                    Icon(if (kind == "channel") Icons.Outlined.Campaign else Icons.Outlined.Group, null, tint = c.accent, modifier = Modifier.size(28.dp))
                }
                Box(Modifier.weight(1f).padding(start = 14.dp)) {
                    if (title.isEmpty()) Text(if (kind == "channel") "Название канала" else "Название группы", color = c.muted, fontSize = 17.sp)
                    BasicTextField(title, { title = it.take(80) }, singleLine = true, textStyle = TextStyle(color = c.text, fontSize = 17.sp), cursorBrush = SolidColor(c.accent), modifier = Modifier.fillMaxWidth())
                }
            }
            Text(if (kind == "channel") "Подписчики (можно добавить позже)" else "Участники", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(start = 6.dp, top = 16.dp, bottom = 6.dp))
            SearchField(q, { q = it }, "Найти людей")
        }
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(8.dp)) {
            items(people, key = { it.id }) { u ->
                val on = chosen.any { it.id == u.id }
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).clickable { if (on) chosen.removeAll { it.id == u.id } else chosen.add(u) }.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(u.name, u.avatar, 46.dp)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(u.name, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Text("@" + (u.username ?: ""), color = c.muted, fontSize = 13.sp)
                    }
                    Icon(if (on) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked, null, tint = if (on) c.accent else c.muted)
                }
            }
        }
        Box(Modifier.navigationBarsPadding().padding(16.dp).fillMaxWidth().height(54.dp).clip(RoundedCornerShape(50))
            .background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(Color(0xFF92DEBE), c.accent, Color(0xFF5FA98B))))
            .clickable(enabled = !busy && title.isNotBlank()) {
                busy = true
                scope.launch {
                    runCatching { repo.createChat(kind, title.trim(), chosen.map { it.id }) }.onSuccess { onCreated(it.id) }.onFailure { toastText(context, humanError(it)) }
                    busy = false
                }
            }, contentAlignment = Alignment.Center) {
            Text(if (chosen.isEmpty()) "Создать" else "Создать · ${chosen.size}", color = c.badgeText, fontSize = 16.sp, fontWeight = FontWeight(650))
        }
    }
}

/** Профиль собеседника или информация о группе (sheet на сайте): аватар, статус, участники, действия. */
@Composable
fun ChatInfoScreen(chat: Chat, onClose: () -> Unit, onGone: () -> Unit, onSearch: (() -> Unit)? = null) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val me = repo.me?.id ?: ""
    var confirm by remember { mutableStateOf<ChatConfirm?>(null) }
    var mute by remember { mutableStateOf(false) }
    BackHandler(onBack = onClose)
    val toast: (String) -> Unit = { toastText(context, it) }
    val startCall = rememberStartCall()
    val joinRoom = rememberJoinRoom()
    val callable = chat.kind == "direct" && chat.peer(me)?.bot != true || chat.kind == "group"
    var extra by remember { mutableStateOf<String?>(null) }
    var forum by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val peer = chat.peer(me)
    LaunchedEffect(chat.id) { if (chat.isGroup) forum = runCatching { repo.chatRaw(chat.id).optInt("forum") == 1 }.getOrDefault(false) }
    when (extra) {
        "manage" -> { ManageChatScreen(chat) { extra = null; scope.launch { forum = runCatching { repo.chatRaw(chat.id).optInt("forum") == 1 }.getOrDefault(forum) } }; return }
        "topics" -> { TopicsScreen(chat) { extra = null }; return }
    }
    val actions = listOfNotNull(
        if (callable) MenuAction(Icons.Outlined.Call, "Аудиозвонок") { startCall(chat, false) } else null,
        if (callable) MenuAction(Icons.Outlined.Videocam, "Видеозвонок") { startCall(chat, true) } else null,
        if (chat.kind == "group" || chat.kind == "channel") MenuAction(Icons.Outlined.GraphicEq, if (chat.kind == "channel") "Трансляция" else "Голосовая комната") { joinRoom(chat) } else null,
        onSearch?.let { MenuAction(Icons.Outlined.Search, "Поиск в переписке", run = it) },
        if (chat.staff && (chat.isGroup || chat.isChannel)) MenuAction(Icons.Outlined.Settings, if (chat.isChannel) "Управление каналом" else "Управление группой") { extra = "manage" } else null,
        if (chat.isGroup && forum) MenuAction(Icons.Outlined.Forum, "Темы") { extra = "topics" } else null,
        MenuAction(Icons.Outlined.Wallpaper, "Обои чата") { extra = "wallpaper" },
        MenuAction(Icons.Outlined.Schedule, "Отложенные сообщения") { extra = "scheduled" },
        if (chat.kind != "saved" && (chat.kind == "direct" || chat.owner)) MenuAction(Icons.Outlined.Shield, if (chat.protected) "Защита контента: включена" else "Защита контента") { extra = "protect" } else null,
        if (!chat.restricted) MenuAction(Icons.Outlined.FileDownload, "Экспорт переписки") { scope.launch { runCatching { exportChat(context, chat) }.onFailure { toast(humanError(it)) } } } else null,
        if (peer != null && !peer.bot) MenuAction(Icons.Outlined.Flag, "Пожаловаться", danger = true) { extra = "report" } else null,
    ) + chatActions(chat, toast, { confirm = it }, { mute = true })
    var peerData by remember(peer?.id) { mutableStateOf<org.json.JSONObject?>(null) }
    val look = peerData?.takeIf { hasProfileLook(it) }
    var photos by remember { mutableStateOf<Pair<List<String>, Int>?>(null) }
    val gallery = peerData?.optJSONObject("profile")?.optJSONArray("gallery")?.let { a -> (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() } }.orEmpty()
    val avatarPhotos = (listOfNotNull(chat.avatar?.takeIf { it.isNotBlank() }) + gallery).distinct()
    val openAvatar = { if (avatarPhotos.isNotEmpty()) photos = avatarPhotos to 0 }
    photos?.let { (ids, at) -> PhotoViewer(ids, at, chat.title) { photos = null } }
    LaunchedEffect(peer?.id) {
        if (peer != null && !peer.bot) peerData = runCatching { repo.profile(peer.id) }.getOrNull()
        val look = peerData?.takeIf { hasProfileLook(it) }
        look?.optJSONObject("profile")?.let { if (look?.optBoolean("vip") == true && profileEffectsOn()) profileEffect(it.optString("effect"), peer!!.id) }
    }
    val lookProfile = look?.optJSONObject("profile")
    LazyColumn(Modifier.fillMaxSize().then(if (lookProfile != null && look?.optBoolean("vip") == true) Modifier.profileBackground(lookProfile) else Modifier.ambient(c)), contentPadding = PaddingValues(bottom = 32.dp)) {
        item {
            Row(Modifier.statusBarsPadding().padding(8.dp)) {
                Box(Modifier.size(48.dp).glass(CircleShape, c).clickable(onClick = onClose), contentAlignment = Alignment.Center) { Icon(Icons.AutoMirrored.Outlined.ArrowBackIos, "Назад", tint = c.text, modifier = Modifier.padding(start = 6.dp).size(20.dp)) }
            }
            val heroSub = when {
                peer != null -> (peer.username?.let { "@$it · " } ?: "") + if (peer.bot) "бот" else lastSeen(peer.online, peer.lastSeen)
                chat.kind == "saved" -> "заметки для себя"
                else -> members(chat.memberCount, chat.isChannel)
            }
            if (look != null) ProfileHero(look, chat.title, chat.avatar, heroSub, peer?.online == true, onAvatar = openAvatar)
            else Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.clip(CircleShape).clickable(enabled = avatarPhotos.isNotEmpty()) { openAvatar() }) { Avatar(chat.title, chat.avatar, 104.dp, saved = chat.kind == "saved") }
                Text(chat.title, color = c.text, fontSize = 24.sp, fontWeight = FontWeight(650), textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp))
                val sub = when {
                    peer != null -> (peer.username?.let { "@$it · " } ?: "") + if (peer.bot) "бот" else lastSeen(peer.online, peer.lastSeen)
                    chat.kind == "saved" -> "заметки для себя"
                    else -> members(chat.memberCount, chat.isChannel)
                }
                Text(sub, color = if (peer?.online == true) c.accent else c.muted, fontSize = 14.sp, modifier = Modifier.padding(top = 4.dp))
                if (chat.about.isNotBlank()) Text(chat.about, color = c.text, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 12.dp))
                Row(Modifier.padding(top = 12.dp).clip(RoundedCornerShape(50)).background(c.accent.copy(alpha = .1f)).padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Lock, null, tint = c.accent, modifier = Modifier.size(14.dp))
                    Text(if (chat.isChannel) "Канал: сообщения видят подписчики" else "Сквозное шифрование, если у всех есть ключи", color = c.accent, fontSize = 12.sp, modifier = Modifier.padding(start = 6.dp))
                }
            }
            Column(Modifier.padding(16.dp).fillMaxWidth().glass(RoundedCornerShape(20.dp), c, shadow = false).padding(vertical = 6.dp)) {
                actions.forEach { a ->
                    Row(Modifier.fillMaxWidth().clickable(onClick = a.run).padding(horizontal = 18.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(a.icon, null, tint = if (a.danger) c.danger else c.accent, modifier = Modifier.size(21.dp))
                        Text(a.label, color = if (a.danger) c.danger else c.text, fontSize = 15.sp, modifier = Modifier.padding(start = 16.dp))
                    }
                }
            }
            if (peer != null && !peer.bot) PeerProfileCard(peer.id) { id -> photos = avatarPhotos.ifEmpty { gallery } to maxOf(0, avatarPhotos.indexOf(id)) }
            if (chat.isGroup || (chat.isChannel && chat.staff)) Text("Участники · ${chat.memberCount}", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(start = 28.dp, bottom = 6.dp))
        }
        if (chat.isGroup || (chat.isChannel && chat.staff)) items(chat.members, key = { it.user.id }) { m ->
            Row(Modifier.padding(horizontal = 16.dp).fillMaxWidth().clip(RoundedCornerShape(15.dp)).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Avatar(m.user.name, m.user.avatar, 44.dp)
                Column(Modifier.weight(1f).padding(start = 12.dp)) {
                    Text(m.user.name + if (m.user.id == me) " (вы)" else "", color = c.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Text(if (m.user.online) "в сети" else lastSeen(false, m.user.lastSeen), color = if (m.user.online) c.accent else c.muted, fontSize = 12.sp)
                }
                when (m.role) { "owner" -> "владелец"; "admin" -> "админ"; else -> null }?.let { Text(it, color = c.accent, fontSize = 12.sp) }
            }
        }
        item { Spacer(Modifier.height(16.dp)) }
    }
    ChatDialogs(chat, confirm, mute, onClose = { confirm = null; mute = false }, onToast = toast, onGone = onGone)
    if (extra == "wallpaper") ChatWallpaperDialog(chat) { extra = null }
    if (extra == "scheduled") ScheduledDialog(chat.id) { extra = null }
    if (extra == "protect") ProtectionDialog(chat) { extra = null }
    if (extra == "report" && peer != null) ReportDialog(peer.id, peer.name) { extra = null }
}
