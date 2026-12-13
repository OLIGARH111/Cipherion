package io.cipherion.app.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsBottomHeight
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.automirrored.outlined.VolumeOff
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.zIndex
import androidx.compose.foundation.combinedClickable
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Done
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.focus.focusRequester
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.BuildConfig
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.searchMessages
import io.cipherion.app.data.Chat
import io.cipherion.app.data.visibleLast
import io.cipherion.app.data.Events
import io.cipherion.app.data.Story
import io.cipherion.app.data.User
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.Calendar
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.foundation.layout.fillMaxHeight
import io.cipherion.app.data.Repository
import androidx.compose.ui.graphics.toComposeImageBitmap

private enum class Tab(val label: String, val icon: ImageVector) {
    Chats("Чаты", Icons.AutoMirrored.Outlined.Chat), Ai("AI", Icons.Outlined.Language), Calls("Звонки", Icons.Outlined.Call), Settings("Настройки", Icons.Outlined.Settings)
}

/** Главный экран: вкладки и нижняя стеклянная панель, как в мобильной веб-версии. */
@Composable
fun ChatListScreen(onOpen: (String) -> Unit, sharedText: String?, onShareDone: () -> Unit, rail: Boolean = false) {
    val c = LocalCipher.current
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var stories by remember { mutableStateOf<List<Story>?>(null) }
    LaunchedEffect(requestTab) { requestTab?.let { tab = it; requestTab = null } }
    // На широком окне, как на сайте: разделы — вертикальной колонкой (.rail) слева от списка, без нижней панели.
    Row(Modifier.fillMaxSize()) {
    if (rail && sharedText == null) RailNav(tab) { tab = it }
    Box(Modifier.weight(1f).fillMaxHeight().ambient(c)) {
        when (Tab.entries[tab]) {
            Tab.Chats -> ChatsTab(onOpen, sharedText, onShareDone) { stories = it }
            Tab.Ai -> AiTab(onOpen)
            Tab.Calls -> CallsTab()
            Tab.Settings -> SettingsTab()
        }
        if (sharedText == null && !rail) BottomNav(tab, Modifier.align(Alignment.BottomCenter)) { tab = it }
        stories?.let { list -> StoryViewer(list) { stories = null } }
        if (storyComposer) StoryCreator { storyComposer = false }
        LaunchedEffect(pendingOpenChat) { pendingOpenChat?.let { pendingOpenChat = null; onOpen(it) } }
    }
    }
}

/** Открыть раздел (0 — чаты … 3 — настройки) из-за пределов списка, например с пустого экрана чата. */
internal var requestTab by mutableStateOf<Int?>(null)
/** Открыть поиск человека, чтобы начать новый разговор. */
internal var requestNewChat by mutableStateOf(false)

// ---------- колонка разделов для компьютера (.rail на сайте) ----------

@Composable
private fun RailNav(selected: Int, onSelect: (Int) -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val auth by repo.auth.collectAsState()
    val me = (auth as? Repository.Auth.SignedIn)?.me
    val logo = remember { runCatching { org.jetbrains.skia.Image.makeFromEncoded(Thread.currentThread().contextClassLoader.getResourceAsStream("icon.png")!!.readBytes()).toComposeImageBitmap() }.getOrNull() }
    val lens = rememberNavLens()
    val glass = glassOn()
    val light = isLightTheme(repo.settings.value)
    val tracker = remember { TabTracker(Tab.entries.size) }
    var navSize by remember { mutableStateOf(androidx.compose.ui.unit.DpSize.Zero) }
    val density = androidx.compose.ui.platform.LocalDensity.current
    tracker.density = density.density
    LaunchedEffect(selected) { lens.update(tracker.rects ?: return@LaunchedEffect, selected) }
    val tab: @Composable (Int, Tab, Boolean) -> Unit = { i, t, interactive ->
        val active = i == selected
        Box(Modifier.padding(vertical = 6.dp).size(49.dp).clip(RoundedCornerShape(17.dp))
            .then(if (active && !glass) Modifier.background(Brush.verticalGradient(listOf(Color(0x47FFFFFF), Color(0x1AFFFFFF), Color(0x0DFFFFFF)))).border(1.dp, Brush.verticalGradient(listOf(Color(0x73FFFFFF), Color(0x1AFFFFFF))), RoundedCornerShape(17.dp)) else Modifier)
            .then(if (interactive) Modifier.onGloballyPositioned { tracker.tab(i, it) { r -> lens.update(r, selected) } }.clickable(interactionSource = null, indication = null) { onSelect(i) } else Modifier),
            contentAlignment = Alignment.Center) {
            Icon(t.icon, t.label, tint = if (active) c.accent else c.muted, modifier = Modifier.size(22.dp))
        }
    }
    Column(Modifier.width(80.dp).fillMaxHeight().padding(vertical = 18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        logo?.let { androidx.compose.foundation.Image(it, "Cipherion", Modifier.size(40.dp).clip(RoundedCornerShape(10.dp))) }
        Spacer(Modifier.height(24.dp))
        Box(Modifier.onGloballyPositioned { tracker.container(it) { r -> lens.update(r, selected) }; navSize = with(density) { androidx.compose.ui.unit.DpSize(it.size.width.toDp(), it.size.height.toDp()) } }
            .lensPress(lens)) {
            if (glass) LensLayer(lens, navSize.width, navSize.height, light) {
                Column(Modifier.padding(6.dp), horizontalAlignment = Alignment.CenterHorizontally) { Tab.entries.forEachIndexed { i, t -> tab(i, t, false) } }
            }
            Column(Modifier.padding(6.dp), horizontalAlignment = Alignment.CenterHorizontally) { Tab.entries.forEachIndexed { i, t -> tab(i, t, true) } }
        }
        Spacer(Modifier.weight(1f))
        if (me != null) Box(Modifier.clip(CircleShape).clickable { onSelect(Tab.Settings.ordinal) }) { Avatar(me.name, me.avatar, 38.dp) }
    }
}

@Composable
private fun ChatsTab(onOpen: (String) -> Unit, sharedText: String?, onShareDone: () -> Unit, onStories: (List<Story>) -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val chats by repo.chats.collectAsState()
    val connection by repo.events.state.collectAsState()
    val typing by repo.typing.collectAsState()
    val stories by repo.stories.collectAsState()
    val event by repo.storyEvent.collectAsState()
    val me = repo.me
    val context = LocalContext.current
    var searching by remember { mutableStateOf(false) }
    LaunchedEffect(requestNewChat) { if (requestNewChat) { searching = true; requestNewChat = false } }
    var query by remember { mutableStateOf("") }
    var people by remember { mutableStateOf<List<User>>(emptyList()) }
    var seasonView by remember { mutableStateOf<String?>(null) }
    when (seasonView) { "review" -> { YearReviewScreen { seasonView = null }; return }; "seasons" -> { SeasonsPage { seasonView = null }; return } }
    val settings by repo.settings.collectAsState()
    var newMenu by remember { mutableStateOf(false) }
    var creating by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) { runCatching { repo.loadStories() } }
    LaunchedEffect(query, searching) {
        if (!searching || query.trim().length < 2) { people = emptyList(); return@LaunchedEffect }
        delay(300)
        people = runCatching { repo.searchUsers(query.trim()) }.getOrDefault(emptyList())
    }

    var searchType by remember { mutableStateOf("messages") }
    var found by remember { mutableStateOf<List<io.cipherion.app.data.Message>>(emptyList()) }
    var finding by remember { mutableStateOf(false) }
    LaunchedEffect(query, searching, searchType) {
        if (!searching || query.trim().length < 2) { found = emptyList(); return@LaunchedEffect }
        finding = true; kotlinx.coroutines.delay(350)
        found = runCatching { repo.searchMessages(query.trim(), searchType) }.getOrDefault(emptyList()); finding = false
    }
    val q = query.trim().lowercase()
    val pins = settings.optJSONArray("pins")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
    // Как renderChats() на сайте: закреплённые — первыми.
    val ordered = chats.sortedByDescending { it.id in pins }
    val folderList = folders(settings)
    val prefs = remember { context.getSharedPreferences("ui", android.content.Context.MODE_PRIVATE) }
    var folderId by remember { mutableStateOf(prefs.getString("folder", "all") ?: "all") }
    val folder = folderList.firstOrNull { it.optString("id") == folderId }
    val muted = settings.optJSONArray("muted")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty().toSet()
    val shown = if (searching && q.isNotEmpty()) ordered.filter { it.title.lowercase().contains(q) }
        else if (folder != null && sharedText == null) ordered.filter { inFolder(it, folder, me?.id ?: "") } else ordered
    val rowTracker = remember { EnterTracker(lastN = 1, limit = 12) }
    rowTracker.update(shown.map { it.id }.asReversed())
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 110.dp)) {
        item {
            Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 24.dp, end = 20.dp, top = 22.dp), verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(buildAnnotatedString { append("Cipherion"); withStyle(SpanStyle(color = c.accent)) { append(".") } },
                        color = c.text, fontSize = 28.sp, fontWeight = FontWeight(560), letterSpacing = (-0.6).sp, lineHeight = 34.sp)
                    val sub = when {
                        sharedText != null -> "Выберите чат, чтобы отправить"
                        connection == Events.State.CONNECTING -> "Соединение…"
                        connection == Events.State.OFFLINE -> "Ожидание сети…"
                        else -> "Ваши разговоры, в одном месте"
                    }
                    Text(sub, color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
                }
                Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (sharedText != null) HeaderButton(Icons.Outlined.Close, "Отмена", onShareDone)
                    HeaderButton(Icons.Outlined.Search, "Поиск") { searching = !searching; if (!searching) query = "" }
                    if (sharedText == null) Box {
                        HeaderButton(Icons.Outlined.Edit, "Новый чат") { newMenu = true }
                        GlassMenu(newMenu, { newMenu = false }, listOf(
                            MenuAction(Icons.Outlined.Search, "Написать человеку") { searching = true },
                            MenuAction(Icons.Outlined.Group, "Новая группа") { creating = "group" },
                            MenuAction(Icons.Filled.Campaign, "Новый канал") { creating = "channel" },
                            MenuAction(Icons.Outlined.BookmarkBorder, "Избранное") { scope.launch { runCatching { repo.savedChat() }.onSuccess(onOpen) } },
                        ))
                    }
                }
            }
        }
        if (searching) item {
            Row(Modifier.padding(horizontal = 24.dp, vertical = 8.dp).fillMaxWidth().height(44.dp).clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .06f))
                .border(1.dp, c.line, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Search, null, tint = c.muted, modifier = Modifier.size(18.dp))
                Box(Modifier.weight(1f).padding(start = 10.dp)) {
                    if (query.isEmpty()) Text("Поиск чатов, людей и сообщений", color = c.muted, fontSize = 13.sp)
                    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
                    BasicTextField(query, { query = it }, singleLine = true, textStyle = TextStyle(color = c.text, fontSize = 13.sp), cursorBrush = SolidColor(c.accent),
                        modifier = Modifier.fillMaxWidth().focusRequester(focus))
                    LaunchedEffect(Unit) { kotlinx.coroutines.delay(60); runCatching { focus.requestFocus() } }
                }
                if (query.isNotEmpty()) Icon(Icons.Outlined.Close, "Очистить", tint = c.muted, modifier = Modifier.size(18.dp).clickable { query = "" })
            }
        } else if (sharedText == null) item {
            StoriesStrip(me, stories, event, onStories)
            SeasonBanner(onReview = { seasonView = "review" }, onOpen = { seasonView = "seasons" })
            // Вкладки папок (folderTabsHTML в public/folders.js) — только если папки созданы.
            if (folderList.isNotEmpty()) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val pick = { id: String -> folderId = id; prefs.edit().putString("folder", id).apply() }
                FolderTab("Все", 0, folder == null) { pick("all") }
                folderList.forEach { f ->
                    val n = chats.count { inFolder(it, f, me?.id ?: "") && it.unread > 0 && it.id !in muted }
                    FolderTab((f.optString("emoji").takeIf { it.isNotBlank() }?.plus(" ") ?: "") + f.optString("title"), n, folder?.optString("id") == f.optString("id")) { pick(f.optString("id")) }
                }
            }
        }
        items(shown, key = { it.id }) { chat ->
            val enter = remember(chat.id) { rowTracker.take(chat.id) }
            Box(Modifier.enterMotion(enter, list = true)) { ChatRow(chat, me?.id ?: "", typing[chat.id]?.takeIf { System.currentTimeMillis() - it.second < 6000 }?.first, pinned = chat.id in pins, onOpen = onOpen) }
        }
        if (searching && q.length >= 2) {
            item {
                Row(Modifier.padding(start = 20.dp, top = 12.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("messages" to "Сообщения", "media" to "Медиа", "links" to "Ссылки").forEach { (k, t) -> Chip(t, searchType == k) { searchType = k } }
                }
            }
            if (found.isEmpty()) item { Text(if (finding) "Ищем…" else "Сообщений не найдено", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(start = 24.dp, top = 6.dp)) }
            items(found, key = { "m-" + it.id }) { m ->
                val chat = chats.firstOrNull { it.id == m.chatId }
                Row(Modifier.padding(horizontal = 14.dp).fillMaxWidth().clip(RoundedCornerShape(15.dp)).clickable { searching = false; query = ""; onOpen(m.chatId) }.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Avatar(chat?.title ?: m.author?.name ?: "?", chat?.avatar ?: m.author?.avatar, 46.dp)
                    Column(Modifier.padding(start = 12.dp).weight(1f)) {
                        Row { Text(chat?.title ?: "Чат", color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, modifier = Modifier.weight(1f)); Text(listTime(m.created), color = c.muted, fontSize = 12.sp) }
                        Text((m.author?.name?.let { "$it: " } ?: "") + m.preview, color = c.muted, fontSize = 13.sp, maxLines = 2)
                    }
                }
            }
        }
        if (searching && people.isNotEmpty()) {
            item { Text("Люди", color = c.muted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 24.dp, top = 14.dp, bottom = 6.dp)) }
            items(people, key = { "u-" + it.id }) { u ->
                Row(Modifier.padding(horizontal = 14.dp).fillMaxWidth().clip(RoundedCornerShape(15.dp))
                    .clickable { scope.launch { runCatching { repo.openDirect(u.id) }.getOrNull()?.let { searching = false; query = ""; onOpen(it.id) } } }
                    .padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(u.name, u.avatar, 52.dp)
                    Column(Modifier.padding(start = 12.dp)) {
                        Text(u.name, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Text("@" + (u.username ?: ""), color = c.muted, fontSize = 13.sp)
                    }
                }
            }
        }
        if (!searching && chats.isEmpty()) item {
            Text("Здесь появятся ваши чаты.\nНажмите ✎, чтобы найти собеседника.", color = c.muted, fontSize = 13.sp, textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(32.dp))
        }
        item { Spacer(Modifier.windowInsetsBottomHeight(WindowInsets.navigationBars)) }
    }
    creating?.let { kind -> Box(Modifier.zIndex(5f)) { NewCommunityScreen(kind, onClose = { creating = null }) { id -> creating = null; onOpen(id) } } }
}

@Composable
private fun HeaderButton(icon: ImageVector, label: String, onClick: () -> Unit) {
    val c = LocalCipher.current
    Box(Modifier.size(40.dp).liquidPress().clip(CircleShape).clickable(interactionSource = null, indication = null, onClick = onClick), contentAlignment = Alignment.Center) {
        Icon(icon, label, tint = c.text.copy(alpha = .82f), modifier = Modifier.size(22.dp))
    }
}

// ---------- истории ----------

@Composable
private fun StoriesStrip(me: User?, stories: List<Story>, event: io.cipherion.app.data.StoryEvent?, onOpen: (List<Story>) -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val groups = stories.groupBy { it.author.id }.values.map { g -> g.sortedBy { it.created } }
    val mine = groups.firstOrNull { it.first().own }
    LazyRow(Modifier.fillMaxWidth().padding(top = 8.dp), contentPadding = PaddingValues(horizontal = 24.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            StoryBubble("Моя история", ring = if (mine != null) c.accent else c.muted.copy(alpha = .7f), onClick = {
                if (mine != null) onOpen(mine) else storyComposer = true
            }) {
                Box {
                    Avatar(me?.name ?: "?", me?.avatar, 54.dp)
                    Box(Modifier.align(Alignment.BottomEnd).offset(4.dp, 4.dp).size(22.dp).clip(CircleShape).background(c.accent).clickable { storyComposer = true }, contentAlignment = Alignment.Center) {
                        Text("+", color = c.onAccent, fontSize = 15.sp, fontWeight = FontWeight.Bold, lineHeight = 15.sp)
                    }
                }
            }
        }
        items(groups.filter { !it.first().own }, key = { it.first().author.id }) { g ->
            val a = g.first().author
            StoryBubble(a.name, ring = if (g.any { !it.viewed }) c.accent else c.line.copy(alpha = .5f), verified = a.verified,
                onClick = { onOpen(g + stories.filter { it.author.id != a.id && !it.own }) }) { Avatar(a.name, a.avatar, 54.dp) }
        }
        item {
            val ev = event
            StoryBubble("События", ring = if (ev != null) Color(0xFFC86CF0) else c.line.copy(alpha = .5f), glow = ev != null, onClick = {}) {
                Box(Modifier.size(54.dp).clip(CircleShape).background(Brush.radialGradient(listOf(Color(0xFF3B1D5C), Color(0xFF140B1F)))), contentAlignment = Alignment.Center) {
                    Text(ev?.emoji?.ifBlank { "✨" } ?: "♡", fontSize = if (ev != null) 26.sp else 22.sp, color = c.text)
                }
            }
        }
    }
}

@Composable
private fun StoryBubble(label: String, ring: Color, verified: Boolean = false, glow: Boolean = false, onClick: () -> Unit, content: @Composable () -> Unit) {
    val c = LocalCipher.current
    Column(Modifier.width(64.dp).clickable(remember { MutableInteractionSource() }, null, onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(64.dp).then(if (glow) Modifier.shadow(10.dp, CircleShape, ambientColor = ring, spotColor = ring) else Modifier)
            .border(2.5.dp, ring, CircleShape).padding(5.dp), contentAlignment = Alignment.Center) { content() }
        Row(Modifier.padding(top = 2.dp).wrapContentWidth(unbounded = true), verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = c.muted, fontSize = 10.sp, letterSpacing = (-0.15).sp, maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 72.dp))
            if (verified) Icon(Icons.Filled.Verified, null, tint = Color(0xFF4DA3FF), modifier = Modifier.padding(start = 2.dp).size(11.dp))
        }
    }
}

// ---------- строка чата (.chat-item) ----------

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun ChatRow(chat: Chat, me: String, typing: String?, pinned: Boolean, onOpen: (String) -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val last = chat.visibleLast(io.cipherion.app.CipherionApp.repo.messages.value[chat.id])
    var menu by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf<ChatConfirm?>(null) }
    var mute by remember { mutableStateOf(false) }
    val toast: (String) -> Unit = { toastText(context, it) }
    val haptics = androidx.compose.ui.platform.LocalHapticFeedback.current
    Box {
    GlassMenu(menu, { menu = false }, chatActions(chat, toast, { confirm = it }, { mute = true }, includeOpen = { onOpen(chat.id) }), offset = DpOffset(120.dp, (-20).dp))
    ChatDialogs(chat, confirm, mute, onClose = { confirm = null; mute = false }, onToast = toast)
    Row(Modifier.padding(horizontal = 14.dp, vertical = 3.dp).fillMaxWidth().height(82.dp).clip(RoundedCornerShape(15.dp))
        .then(if (menu) Modifier.background(c.text.copy(alpha = .06f)) else Modifier)
        .combinedClickable(onClick = { onOpen(chat.id) }, onLongClick = { haptics.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.LongPress); menu = true }).padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Avatar(chat.title, chat.avatar, 52.dp, saved = chat.kind == "saved")
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                    when {
                        chat.isChannel -> Icon(Icons.Filled.Campaign, null, tint = c.accent, modifier = Modifier.padding(end = 5.dp).size(15.dp))
                        chat.isGroup -> Icon(Icons.Outlined.Group, null, tint = c.accent, modifier = Modifier.padding(end = 5.dp).size(15.dp))
                    }
                    Text(chat.title, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    if (chat.verified) Icon(Icons.Filled.Verified, "Подтверждён", tint = Color(0xFF4DA3FF), modifier = Modifier.padding(start = 6.dp).size(15.dp))
                    if (chat.muted) Icon(Icons.AutoMirrored.Outlined.VolumeOff, "Без звука", tint = c.muted, modifier = Modifier.padding(start = 4.dp).size(13.dp))
                }
                if (last != null && last.userId == me && !last.deleted) {
                    val read = chat.members.any { it.user.id != me && it.readAt >= last.created }
                    Icon(if (read) Icons.Filled.DoneAll else Icons.Filled.Done, null, tint = c.accent, modifier = Modifier.padding(end = 3.dp).size(15.dp))
                }
                Text(listTime(chat.sortTime), color = c.muted, fontSize = 11.sp)
            }
            Spacer(Modifier.height(4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                val text = when {
                    typing != null -> if (chat.kind == "direct") "печатает…" else "$typing печатает…"
                    chat.draft != null -> null
                    last == null -> if (chat.isChannel) members(chat.memberCount, true) else "Нет сообщений"
                    else -> {
                        val who = when { chat.kind == "direct" && last.userId != me -> ""; chat.isChannel -> ""; last.userId == me -> "Вы: "; else -> (last.author?.name?.substringBefore(' ') ?: "") + ": " }
                        who + last.preview.replace('\n', ' ')
                    }
                }
                if (text == null) Text(buildAnnotatedString { withStyle(SpanStyle(color = c.danger)) { append("Черновик: ") }; append(chat.draft!!.replace('\n', ' ')) },
                    color = c.text, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 13.sp, modifier = Modifier.weight(1f))
                else Text(text, color = if (typing != null) c.accent else c.text, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 13.sp, modifier = Modifier.weight(1f))
                if (chat.mentions > 0) Badge("@", c.accent, c.badgeText)
                if (chat.unread > 0) Badge(if (chat.unread > 999) "999+" else chat.unread.toString(), if (chat.muted) c.muted else c.accent, c.badgeText)
                else if (pinned) Icon(Icons.Outlined.PushPin, "Закреплён", tint = c.muted, modifier = Modifier.padding(start = 6.dp).size(16.dp))
            }
        }
    }
    }
}

/** .badge: минимум 18, скругление 7, акцентная подсветка. */
@Composable
private fun Badge(text: String, bg: Color, fg: Color) {
    Box(Modifier.padding(start = 6.dp).shadow(6.dp, RoundedCornerShape(7.dp), ambientColor = bg, spotColor = bg).widthIn(min = 18.dp).height(18.dp)
        .clip(RoundedCornerShape(7.dp)).background(bg).padding(horizontal = 5.dp), contentAlignment = Alignment.Center) {
        Text(text, color = fg, fontSize = 10.sp, fontWeight = FontWeight(650), lineHeight = 10.sp)
    }
}

// ---------- нижняя навигация (.nav, liquid glass) ----------

@Composable
private fun BottomNav(selected: Int, modifier: Modifier, onSelect: (Int) -> Unit) {
    val c = LocalCipher.current
    val pill = RoundedCornerShape(50)
    val lens = rememberNavLens()
    val glass = glassOn()
    val light = isLightTheme(CipherionApp.repo.settings.value)
    val tracker = remember { TabTracker(Tab.entries.size) }
    var navSize by remember { mutableStateOf(androidx.compose.ui.unit.DpSize.Zero) }
    val density = androidx.compose.ui.platform.LocalDensity.current
    tracker.density = density.density
    LaunchedEffect(selected) { lens.update(tracker.rects ?: return@LaunchedEffect, selected) }
    val tab: @Composable androidx.compose.foundation.layout.RowScope.(Int, Tab, Boolean) -> Unit = { i, t, interactive ->
        val active = i == selected
        Column(Modifier.weight(1f).height(56.dp).clip(pill)
            .then(if (active && !glass) Modifier.background(Brush.verticalGradient(listOf(Color(0x47FFFFFF), Color(0x1AFFFFFF), Color(0x0DFFFFFF)))).border(1.dp, Brush.verticalGradient(listOf(Color(0x73FFFFFF), Color(0x1AFFFFFF))), pill) else Modifier)
            .then(if (interactive) Modifier.onGloballyPositioned { tracker.tab(i, it) { r -> lens.update(r, selected) } }.clickable(interactionSource = null, indication = null) { onSelect(i) } else Modifier),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Icon(t.icon, null, tint = if (active) c.accent else c.text, modifier = Modifier.size(22.dp))
            Text(t.label, color = if (active) c.accent else c.text, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, modifier = Modifier.padding(top = 2.dp))
        }
    }
    Box(modifier.navigationBarsPadding().padding(start = 14.dp, end = 14.dp, bottom = 14.dp).fillMaxWidth().height(68.dp)
        .shadow(24.dp, pill, ambientColor = Color(0x66000000), spotColor = Color(0x66000000)).clip(pill).background(c.nav).border(1.dp, c.navLine, pill)
        .onGloballyPositioned { tracker.container(it) { r -> lens.update(r, selected) }; navSize = with(density) { androidx.compose.ui.unit.DpSize(it.size.width.toDp(), it.size.height.toDp()) } }
        .lensPress(lens)) {
        if (glass) LensLayer(lens, navSize.width, navSize.height, light) {
            Row(Modifier.fillMaxSize().padding(6.dp), verticalAlignment = Alignment.CenterVertically) { Tab.entries.forEachIndexed { i, t -> tab(i, t, false) } }
        }
        Row(Modifier.fillMaxSize().padding(6.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Tab.entries.forEachIndexed { i, t -> tab(i, t, true) }
        }
    }
}

/** Где лежат вкладки внутри панели (в dp) — для линзы. */
private class TabTracker(val count: Int) {
    var density = 1f
    private var box: androidx.compose.ui.layout.LayoutCoordinates? = null
    private val tabs = arrayOfNulls<androidx.compose.ui.layout.LayoutCoordinates>(count)
    var rects: List<androidx.compose.ui.geometry.Rect>? = null
    fun container(c: androidx.compose.ui.layout.LayoutCoordinates, changed: (List<androidx.compose.ui.geometry.Rect>) -> Unit) { box = c; compute(changed) }
    fun tab(i: Int, c: androidx.compose.ui.layout.LayoutCoordinates, changed: (List<androidx.compose.ui.geometry.Rect>) -> Unit) { tabs[i] = c; compute(changed) }
    private fun compute(changed: (List<androidx.compose.ui.geometry.Rect>) -> Unit) {
        val b = box?.takeIf { it.isAttached } ?: return
        val d = density
        val list = tabs.map { t ->
            if (t == null || !t.isAttached) return
            val r = b.localBoundingBoxOf(t, clipBounds = false)
            androidx.compose.ui.geometry.Rect(r.left / d, r.top / d, r.right / d, r.bottom / d)
        }
        if (list != rects) { rects = list; changed(list) }
    }
}

// ---------- остальные вкладки ----------

@Composable
internal fun TabHeader(title: String, subtitle: String) {
    val c = LocalCipher.current
    Column(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 24.dp, end = 24.dp, top = 22.dp)) {
        Text(buildAnnotatedString { append(title); withStyle(SpanStyle(color = c.accent)) { append(".") } }, color = c.text, fontSize = 28.sp, fontWeight = FontWeight(560), letterSpacing = (-0.6).sp)
        Text(subtitle, color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
private fun PlaceholderTab(title: String, subtitle: String, text: String, icon: ImageVector) {
    val c = LocalCipher.current
    val context = LocalContext.current
    Column(Modifier.fillMaxSize()) {
        TabHeader(title, subtitle)
        Column(Modifier.fillMaxWidth().padding(24.dp).glass(RoundedCornerShape(20.dp), c).padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(64.dp).clip(CircleShape).background(c.accent.copy(alpha = .14f)), contentAlignment = Alignment.Center) { Icon(icon, null, tint = c.accent, modifier = Modifier.size(30.dp)) }
            Text(text, color = c.muted, fontSize = 14.sp, textAlign = TextAlign.Center, lineHeight = 20.sp, modifier = Modifier.padding(top = 16.dp))
            GlassAction(Icons.Outlined.OpenInBrowser, "Открыть сайт") { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(CipherionApp.repo.api.origin + "/"))) }
        }
    }
}

@Composable
internal fun GlassAction(icon: ImageVector, label: String, tint: Color? = null, onClick: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.padding(top = 14.dp).fillMaxWidth().height(48.dp).clip(RoundedCornerShape(50)).background(c.text.copy(alpha = .06f)).border(1.dp, c.line, RoundedCornerShape(50))
        .clickable(onClick = onClick).padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
        Icon(icon, null, tint = tint ?: c.accent, modifier = Modifier.size(19.dp))
        Text(label, color = tint ?: c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 10.dp))
    }
}

@Composable
private fun FolderTab(label: String, count: Int, active: Boolean, onClick: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.clip(RoundedCornerShape(50)).background(if (active) c.accent else c.text.copy(alpha = .07f)).clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = if (active) c.onAccent else c.text, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1)
        if (count > 0) Text(if (count > 99) "99+" else count.toString(), color = if (active) c.accent else c.badgeText, fontSize = 11.sp, fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(start = 6.dp).clip(RoundedCornerShape(50)).background(if (active) c.onAccent else c.accent).padding(horizontal = 6.dp, vertical = 1.dp))
    }
}
