package io.cipherion.app.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Events
import io.cipherion.app.data.User
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun ChatListScreen(onOpen: (String) -> Unit, sharedText: String?, onShareDone: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val chats by repo.chats.collectAsState()
    val connection by repo.events.state.collectAsState()
    val typing by repo.typing.collectAsState()
    val me = repo.me
    var menu by remember { mutableStateOf(false) }
    var searching by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var people by remember { mutableStateOf<List<User>>(emptyList()) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(query, searching) {
        if (!searching || query.trim().length < 2) { people = emptyList(); return@LaunchedEffect }
        delay(300)
        people = runCatching { repo.searchUsers(query.trim()) }.getOrDefault(emptyList())
    }

    Box(Modifier.fillMaxSize().background(c.bg)) {
        Column(Modifier.fillMaxSize()) {
            Row(Modifier.fillMaxWidth().background(c.surface).statusBarsPadding().height(56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                if (searching) {
                    IconButton({ searching = false; query = "" }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = c.text) }
                    TextField(query, { query = it }, placeholder = { Text("Поиск чатов и людей") }, singleLine = true, modifier = Modifier.weight(1f),
                        colors = TextFieldDefaults.colors(focusedContainerColor = Color.Transparent, unfocusedContainerColor = Color.Transparent, focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent, cursorColor = c.accent))
                    if (query.isNotEmpty()) IconButton({ query = "" }) { Icon(Icons.Default.Close, "Очистить", tint = c.muted) }
                } else {
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(if (sharedText != null) "Отправить…" else when (connection) { Events.State.ONLINE -> "Cipherion"; Events.State.CONNECTING -> "Соединение…"; Events.State.OFFLINE -> "Ожидание сети…" },
                            fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = c.text)
                    }
                    if (sharedText != null) IconButton(onShareDone) { Icon(Icons.Default.Close, "Отмена", tint = c.text) }
                    IconButton({ searching = true }) { Icon(Icons.Default.Search, "Поиск", tint = c.text) }
                    Box {
                        IconButton({ menu = true }) { Icon(Icons.Default.MoreVert, "Меню", tint = c.text) }
                        DropdownMenu(menu, { menu = false }) {
                            DropdownMenuItem(text = { Text(me?.let { "${it.name} · @${it.username ?: ""}" } ?: "") }, onClick = { menu = false }, enabled = false)
                            DropdownMenuItem(text = { Text("Выйти") }, leadingIcon = { Icon(Icons.AutoMirrored.Filled.Logout, null) }, onClick = { menu = false; scope.launch { repo.signOut() } })
                        }
                    }
                }
            }
            val q = query.trim().lowercase()
            val shown = if (searching && q.isNotEmpty()) chats.filter { it.title.lowercase().contains(q) } else chats
            LazyColumn(Modifier.fillMaxSize()) {
                items(shown, key = { it.id }) { chat ->
                    ChatRow(chat, me?.id ?: "", typing[chat.id]?.takeIf { System.currentTimeMillis() - it.second < 6000 }?.first) { onOpen(chat.id) }
                }
                if (searching && people.isNotEmpty()) {
                    item { Text("Люди", color = c.accent, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(16.dp, 12.dp)) }
                    items(people, key = { "u-" + it.id }) { u ->
                        Row(Modifier.fillMaxWidth().clickable { scope.launch { runCatching { repo.openDirect(u.id) }.getOrNull()?.let { searching = false; query = ""; onOpen(it.id) } } }.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Avatar(u.name, u.avatar, 46.dp)
                            Column(Modifier.padding(start = 12.dp)) {
                                Text(u.name, color = c.text, fontWeight = FontWeight.Medium)
                                Text("@" + (u.username ?: ""), color = c.muted, fontSize = 14.sp)
                            }
                        }
                    }
                }
                item { Spacer(Modifier.navigationBarsPadding().height(88.dp)) }
            }
        }
        if (!searching && sharedText == null) FloatingActionButton(onClick = { searching = true }, containerColor = c.accent, contentColor = c.onAccent, shape = CircleShape,
            modifier = Modifier.align(Alignment.BottomEnd).navigationBarsPadding().padding(20.dp)) { Icon(Icons.Default.Edit, "Новый чат") }
    }
}

@Composable
private fun ChatRow(chat: Chat, me: String, typing: String?, onClick: () -> Unit) {
    val c = LocalCipher.current
    val last = chat.last
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 10.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
        Avatar(chat.title, chat.avatar, 54.dp, saved = chat.kind == "saved")
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                if (last?.encrypted == true) Icon(Icons.Default.Lock, null, tint = c.accent, modifier = Modifier.size(14.dp).padding(end = 3.dp))
                Text(chat.title, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                if (chat.verified) Icon(Icons.Default.Verified, "Подтверждён", tint = Color(0xFF4DA3FF), modifier = Modifier.padding(start = 4.dp).size(16.dp))
                if (chat.muted) Icon(Icons.AutoMirrored.Filled.VolumeOff, "Без звука", tint = c.muted, modifier = Modifier.padding(start = 4.dp).size(14.dp))
                }
                if (last != null && last.userId == me && !last.deleted) {
                    val read = chat.members.any { it.user.id != me && it.readAt >= last.created }
                    Icon(if (read) Icons.Default.DoneAll else Icons.Default.Check, null, tint = c.accent, modifier = Modifier.size(16.dp).padding(end = 2.dp))
                }
                Text(listTime(chat.sortTime), color = c.muted, fontSize = 13.sp)
            }
            Spacer(Modifier.height(3.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                val text = when {
                    typing != null -> if (chat.kind == "direct") "печатает…" else "$typing печатает…"
                    chat.draft != null -> "Черновик: ${chat.draft}"
                    last == null -> if (chat.isChannel) members(chat.memberCount, true) else "Нет сообщений"
                    else -> {
                        val who = when { chat.kind == "direct" || chat.isChannel -> ""; last.userId == me -> "Вы: "; else -> (last.author?.name?.substringBefore(' ') ?: "") + ": " }
                        who + last.preview.replace('\n', ' ')
                    }
                }
                Text(text, color = if (typing != null || chat.draft != null) c.accent else c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 15.sp, modifier = Modifier.weight(1f))
                if (chat.mentions > 0) Badge("@", c.accent, c.onAccent)
                if (chat.unread > 0) Badge(if (chat.unread > 999) "999+" else chat.unread.toString(), if (chat.muted) c.muted else c.accent, c.onAccent)
            }
        }
    }
    HorizontalDivider(Modifier.padding(start = 76.dp), color = c.divider, thickness = 0.5.dp)
}

@Composable
private fun Badge(text: String, bg: Color, fg: Color) {
    Box(Modifier.padding(start = 6.dp).widthIn(min = 22.dp).height(22.dp).clip(RoundedCornerShape(11.dp)).background(bg).padding(horizontal = 6.dp), contentAlignment = Alignment.Center) {
        Text(text, color = fg, fontSize = 12.sp, fontWeight = FontWeight.Bold)
    }
}
