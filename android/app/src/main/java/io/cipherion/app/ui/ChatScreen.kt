package io.cipherion.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Message
import io.cipherion.app.data.SendState
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

private val quickReactions = listOf("👍", "❤️", "🔥", "😂", "🙏", "🎉", "✨", "🚀")

@Composable
fun ChatScreen(chatId: String, initialText: String?, onBack: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val chats by repo.chats.collectAsState()
    val all by repo.messages.collectAsState()
    val typingMap by repo.typing.collectAsState()
    val olderMap by repo.hasOlder.collectAsState()
    val chat = chats.firstOrNull { it.id == chatId }
    val me = repo.me?.id ?: ""
    val messages = all[chatId].orEmpty()
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var text by remember { mutableStateOf(initialText ?: chat?.draft ?: "") }
    var replyTo by remember { mutableStateOf<Message?>(null) }
    var editing by remember { mutableStateOf<Message?>(null) }
    var selected by remember { mutableStateOf<Message?>(null) }
    var confirmDelete by remember { mutableStateOf<Message?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val clipboard = LocalClipboardManager.current
    val haptics = LocalHapticFeedback.current

    BackHandler(onBack = onBack)
    LaunchedEffect(chatId) {
        repo.visibleChat = chatId
        repo.loadCachedMessages(chatId)
        runCatching { repo.loadMessages(chatId) }.onFailure { error = it.message }
        repo.markRead(chatId)
    }
    androidx.compose.runtime.DisposableEffect(chatId) { onDispose { if (repo.visibleChat == chatId) repo.visibleChat = null } }

    // Новые сообщения внизу: держим ленту у последнего сообщения, если человек и так был внизу.
    val reversed = remember(messages) { messages.asReversed() }
    LaunchedEffect(messages.lastOrNull()?.id, messages.size) {
        if (list.firstVisibleItemIndex <= 2) list.animateScrollToItem(0)
        messages.lastOrNull { it.userId != me && it.state == SendState.SENT }?.let { if (chat?.unread ?: 0 > 0) repo.markRead(chatId, it.id) }
    }
    val nearTop by remember { derivedStateOf { list.layoutInfo.visibleItemsInfo.lastOrNull()?.index?.let { it >= reversed.size - 5 } ?: false } }
    LaunchedEffect(nearTop) { if (nearTop && olderMap[chatId] == true) runCatching { repo.loadOlder(chatId) } }
    val showDown by remember { derivedStateOf { list.firstVisibleItemIndex > 3 } }

    Column(Modifier.fillMaxSize().background(c.chatBg).imePadding()) {
        // Шапка
        Row(Modifier.fillMaxWidth().background(c.surface).statusBarsPadding().height(56.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = c.text) }
            if (chat != null) {
                Avatar(chat.title, chat.avatar, 40.dp, saved = chat.kind == "saved")
                Column(Modifier.padding(start = 10.dp).weight(1f)) {
                    Text(chat.title, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val typing = typingMap[chatId]?.takeIf { System.currentTimeMillis() - it.second < 6000 }
                    val sub = when {
                        typing != null -> if (chat.kind == "direct") "печатает…" else "${typing.first} печатает…"
                        chat.kind == "saved" -> ""
                        chat.kind == "direct" -> chat.peer(me)?.let { if (it.bot) "бот" else lastSeen(it.online, it.lastSeen) } ?: ""
                        else -> members(chat.memberCount, chat.isChannel)
                    }
                    if (sub.isNotEmpty()) Text(sub, color = if (typing != null || sub == "в сети") c.accent else c.muted, fontSize = 13.sp, maxLines = 1)
                }
            }
        }

        Box(Modifier.weight(1f).fillMaxWidth()) {
            LazyColumn(state = list, reverseLayout = true, modifier = Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 8.dp)) {
                itemsIndexed(reversed, key = { _, m -> m.clientId ?: m.id }) { i, m ->
                    val older = reversed.getOrNull(i + 1)
                    val newer = reversed.getOrNull(i - 1)
                    val mine = m.userId == me
                    val groupedWithNewer = newer != null && newer.userId == m.userId && sameDay(newer.created, m.created) && newer.created - m.created < 5 * 60_000
                    Column {
                        if (older == null || !sameDay(older.created, m.created)) DayChip(m.created)
                        val replied = m.replyTo?.let { id -> messages.firstOrNull { it.id == id } }
                        Bubble(m, mine, chat, me, replied, tail = !groupedWithNewer,
                            onLong = { haptics.performHapticFeedback(HapticFeedbackType.LongPress); selected = m },
                            onSwipeReply = { if (m.state == SendState.SENT && !m.deleted) { replyTo = m; editing = null } },
                            onRetry = { repo.retry(m) })
                    }
                }
            }
            if (messages.isEmpty()) Text("Здесь пока нет сообщений", color = c.muted, modifier = Modifier.align(Alignment.Center).background(c.surface.copy(alpha = .7f), RoundedCornerShape(12.dp)).padding(14.dp, 8.dp))
            if (showDown) Box(modifier = Modifier.align(Alignment.BottomEnd).padding(14.dp)) {
                SmallFloatingActionButton({ scope.launch { list.animateScrollToItem(0) } }, containerColor = c.surface, contentColor = c.text, shape = CircleShape) {
                    Icon(Icons.Default.KeyboardArrowDown, "Вниз")
                }
            }
            error?.let { e ->
                Text(e, color = Color.White, modifier = Modifier.align(Alignment.TopCenter).padding(8.dp).background(c.danger, RoundedCornerShape(10.dp)).clickable { error = null }.padding(12.dp, 6.dp))
            }
        }

        // Поле ввода
        if (chat?.canPost != false) {
            Column(Modifier.fillMaxWidth().background(c.surface).navigationBarsPadding()) {
                val bar = editing?.let { "Редактирование" to it } ?: replyTo?.let { (it.author?.name ?: "Ответ") to it }
                if (bar != null) Row(Modifier.fillMaxWidth().padding(start = 12.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(if (editing != null) Icons.Default.Edit else Icons.AutoMirrored.Filled.Reply, null, tint = c.accent)
                    Box(Modifier.padding(horizontal = 10.dp).width(2.dp).height(34.dp).background(c.accent))
                    Column(Modifier.weight(1f)) {
                        Text(bar.first, color = c.accent, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Text(bar.second.preview, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 14.sp)
                    }
                    IconButton({ if (editing != null) text = ""; replyTo = null; editing = null }) { Icon(Icons.Default.Close, "Отменить", tint = c.muted) }
                }
                Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.Bottom) {
                    Box(Modifier.weight(1f).heightIn(min = 44.dp).clip(RoundedCornerShape(22.dp)).background(c.surfaceHigh).padding(horizontal = 16.dp, vertical = 11.dp)) {
                        if (text.isEmpty()) Text(if (chat?.isChannel == true) "Публикация" else "Сообщение", color = c.muted, fontSize = 16.sp)
                        BasicTextField(text, { text = it; if (it.isNotBlank()) repo.typing(chatId) }, textStyle = TextStyle(color = c.text, fontSize = 16.sp),
                            cursorBrush = SolidColor(c.accent), maxLines = 6, modifier = Modifier.fillMaxWidth())
                    }
                    val canSend = text.isNotBlank()
                    val scale by animateFloatAsState(if (canSend) 1f else 0.8f, label = "send")
                    IconButton(onClick = {
                        val value = text.trim(); if (value.isEmpty()) return@IconButton
                        val e = editing
                        if (e != null) scope.launch { runCatching { repo.edit(e, value) }.onFailure { error = it.message } }
                        else repo.send(chatId, value, replyTo?.id)
                        text = ""; replyTo = null; editing = null
                        scope.launch { list.animateScrollToItem(0) }
                    }, enabled = canSend, modifier = Modifier.padding(start = 6.dp).size(44.dp).clip(CircleShape).background(if (canSend) c.accent else c.surfaceHigh)) {
                        Icon(if (editing != null) Icons.Default.Check else Icons.AutoMirrored.Filled.Send, "Отправить", tint = if (canSend) c.onAccent else c.muted,
                            modifier = Modifier.size((22 * scale).dp))
                    }
                }
            }
        } else {
            Box(Modifier.fillMaxWidth().background(c.surface).navigationBarsPadding().height(52.dp), contentAlignment = Alignment.Center) {
                Text(if (chat.isChannel) "Только администраторы публикуют в канале" else "Отправка сообщений недоступна", color = c.muted)
            }
        }
    }

    // Меню сообщения
    selected?.let { m ->
        val mine = m.userId == me
        AlertDialog(
            onDismissRequest = { selected = null },
            confirmButton = {}, containerColor = c.surface,
            text = {
                Column {
                    if (m.state == SendState.SENT && !m.deleted) Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        quickReactions.forEach { e ->
                            Text(e, fontSize = 26.sp, modifier = Modifier.clip(CircleShape).background(if (m.myReaction == e) c.accent.copy(alpha = .25f) else Color.Transparent)
                                .clickable { selected = null; scope.launch { runCatching { repo.react(m, e) }.onFailure { error = it.message } } }.padding(4.dp))
                        }
                    }
                    MenuItem(Icons.AutoMirrored.Filled.Reply, "Ответить", m.state == SendState.SENT && !m.deleted) { replyTo = m; editing = null; selected = null }
                    MenuItem(Icons.Default.ContentCopy, "Копировать", m.body.isNotBlank() && !m.locked) { clipboard.setText(AnnotatedString(m.body)); selected = null }
                    MenuItem(Icons.Default.Edit, "Изменить", mine && m.kind == "text" && m.state == SendState.SENT && !m.deleted && !m.locked) { editing = m; replyTo = null; text = m.body; selected = null }
                    MenuItem(Icons.Default.Delete, "Удалить", (mine || chat?.let { it.isGroup || it.isChannel } == true) && !m.deleted, c.danger) { confirmDelete = m; selected = null }
                }
            },
        )
    }
    confirmDelete?.let { m ->
        AlertDialog(onDismissRequest = { confirmDelete = null }, containerColor = c.surface,
            title = { Text("Удалить сообщение?") }, text = { Text("Сообщение удалится у всех участников чата.") },
            confirmButton = { TextButton({ confirmDelete = null; scope.launch { runCatching { repo.delete(m) }.onFailure { error = it.message } } }) { Text("Удалить", color = c.danger) } },
            dismissButton = { TextButton({ confirmDelete = null }) { Text("Отмена") } })
    }
}

@Composable
private fun MenuItem(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, enabled: Boolean, color: Color? = null, onClick: () -> Unit) {
    if (!enabled) return
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable(onClick = onClick).padding(vertical = 12.dp, horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = color ?: c.muted); Spacer(Modifier.width(16.dp)); Text(label, color = color ?: c.text, fontSize = 16.sp)
    }
}

@Composable
private fun DayChip(ms: Long) {
    val c = LocalCipher.current
    Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
        Text(dayLabel(ms), color = c.text, fontSize = 13.sp, fontWeight = FontWeight.Medium,
            modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(c.surface.copy(alpha = .85f)).padding(horizontal = 10.dp, vertical = 4.dp))
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(m: Message, mine: Boolean, chat: Chat?, me: String, replied: Message?, tail: Boolean, onLong: () -> Unit, onSwipeReply: () -> Unit, onRetry: () -> Unit) {
    val c = LocalCipher.current
    val bg = if (mine) c.bubbleOut else c.bubbleIn
    val fg = if (mine) c.onBubbleOut else c.text
    val showAuthor = !mine && chat != null && chat.isGroup && tail
    var drag by remember { mutableFloatStateOf(0f) }
    val shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp, bottomStart = if (!mine && tail) 4.dp else 16.dp, bottomEnd = if (mine && tail) 4.dp else 16.dp)

    Row(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = if (tail) 3.dp else 1.dp)
            .pointerInput(m.id) {
                // Свайп влево — ответить, как в Telegram.
                detectHorizontalDragGestures(onDragEnd = { if (drag < -120f) onSwipeReply(); drag = 0f }, onDragCancel = { drag = 0f }) { _, d -> drag = (drag + d).coerceIn(-180f, 0f) }
            }
            .offset { IntOffset(drag.roundToInt(), 0) },
        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start, verticalAlignment = Alignment.Bottom,
    ) {
        if (!mine && chat?.isGroup == true) {
            if (tail) Avatar(m.author?.name ?: "?", m.author?.avatar, 34.dp) else Spacer(Modifier.width(34.dp))
            Spacer(Modifier.width(6.dp))
        }
        Column(
            Modifier.widthIn(max = 310.dp).clip(shape).background(bg).combinedClickable(onClick = { if (m.state == SendState.FAILED) onRetry() }, onLongClick = onLong).padding(horizontal = 10.dp, vertical = 6.dp),
        ) {
            if (showAuthor) Text(m.author?.name ?: "", color = c.accent, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            m.forwarded?.let { Text("Переслано от $it", color = c.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium) }
            if (replied != null) Row(Modifier.padding(vertical = 3.dp).clip(RoundedCornerShape(6.dp)).background(fg.copy(alpha = .08f))) {
                Box(Modifier.width(3.dp).height(38.dp).background(c.accent))
                Column(Modifier.padding(horizontal = 8.dp, vertical = 3.dp)) {
                    Text(replied.author?.name ?: "", color = c.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                    Text(replied.preview, color = fg.copy(alpha = .8f), fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (m.mediaId != null && !m.deleted && m.kind == "photo" && m.mediaType != "application/x-cipherion-sealed") {
                AsyncImage(model = CipherionApp.repo.api.mediaUrl(m.mediaId), contentDescription = "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Crop,
                    modifier = Modifier.padding(vertical = 3.dp).widthIn(max = 290.dp).heightIn(max = 340.dp).clip(RoundedCornerShape(12.dp)))
            }
            val body = when {
                m.deleted -> "Сообщение удалено"
                m.kind == "text" || m.body.isNotBlank() -> m.body
                else -> m.preview
            }
            Row(verticalAlignment = Alignment.Bottom) {
                Text(body, color = if (m.deleted || m.locked) fg.copy(alpha = .6f) else fg, fontSize = 16.sp, lineHeight = 21.sp, modifier = Modifier.weight(1f, fill = false))
                Spacer(Modifier.width(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                    if (m.encrypted) Icon(Icons.Default.Lock, "Зашифровано", tint = fg.copy(alpha = .5f), modifier = Modifier.size(11.dp))
                    if (m.edited > 0) Text("изм. ", color = fg.copy(alpha = .55f), fontSize = 11.sp)
                    Text(time(m.created), color = fg.copy(alpha = .55f), fontSize = 11.sp)
                    if (mine) {
                        Spacer(Modifier.width(3.dp))
                        when (m.state) {
                            SendState.PENDING -> Icon(Icons.Default.Schedule, "Отправляется", tint = fg.copy(alpha = .55f), modifier = Modifier.size(14.dp))
                            SendState.FAILED -> Icon(Icons.Default.ErrorOutline, "Не отправлено — нажмите, чтобы повторить", tint = c.danger, modifier = Modifier.size(15.dp))
                            SendState.SENT -> {
                                val read = chat?.members?.any { it.user.id != me && it.readAt >= m.created } == true
                                Icon(if (read) Icons.Default.DoneAll else Icons.Default.Check, if (read) "Прочитано" else "Отправлено", tint = c.accent, modifier = Modifier.size(15.dp))
                            }
                        }
                    }
                }
            }
            if (m.reactions.isNotEmpty()) Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                m.reactions.forEach { (e, n) ->
                    Text("$e $n", fontSize = 13.sp, color = fg, modifier = Modifier.clip(RoundedCornerShape(12.dp))
                        .background(if (m.myReaction == e) c.accent.copy(alpha = .35f) else fg.copy(alpha = .1f)).padding(horizontal = 7.dp, vertical = 2.dp))
                }
            }
        }
    }
}
