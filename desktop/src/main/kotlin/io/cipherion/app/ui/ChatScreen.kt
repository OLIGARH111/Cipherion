package io.cipherion.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.material.icons.outlined.SmartToy
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material.icons.outlined.AutoAwesome
import io.cipherion.app.data.launchMiniApp
import io.cipherion.app.data.sendTreat
import androidx.compose.ui.draw.alpha
import io.cipherion.app.data.chatMembers
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.outlined.Celebration
import androidx.compose.material.icons.outlined.FormatBold
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Subtitles
import androidx.compose.material.icons.outlined.LocationOff
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.automirrored.outlined.Forward
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Poll
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.CheckCircleOutline
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.horizontalScroll
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.material.icons.automirrored.outlined.ArrowBackIos
import androidx.compose.material.icons.automirrored.outlined.Reply
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EmojiEmotions
import androidx.compose.material.icons.outlined.Keyboard
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.clickable
import io.cipherion.app.data.chatRaw
import io.cipherion.app.data.schedule
import io.cipherion.app.data.transcribe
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
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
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
import androidx.compose.material.icons.filled.PlayArrow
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
import androidx.compose.ui.zIndex
import androidx.compose.ui.layout.onSizeChanged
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
import coil3.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Message
import io.cipherion.app.data.SendState
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

private fun toast(ctx: android.content.Context, text: String) = android.widget.Toast.makeText(ctx, text, android.widget.Toast.LENGTH_SHORT).show()

private val quickReactions = listOf("👍", "❤️", "🔥", "😂", "🙏", "🎉", "✨", "💎", "🚀", "🌟")

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ChatScreen(chatId: String, initialText: String?, initialFiles: List<android.net.Uri> = emptyList(), onBack: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val chats by repo.chats.collectAsState()
    val all by repo.messages.collectAsState()
    val typingMap by repo.typing.collectAsState()
    val olderMap by repo.hasOlder.collectAsState()
    val chat = chats.firstOrNull { it.id == chatId }
    val me = repo.me?.id ?: ""
    // Удалённые сообщения в ленте не показываются, как на сайте.
    val messages = remember(all[chatId]) { all[chatId].orEmpty().filter { !it.deleted } }
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var text by remember { mutableStateOf(initialText ?: chat?.draft ?: "") }
    var replyTo by remember { mutableStateOf<Message?>(null) }
    var editing by remember { mutableStateOf<Message?>(null) }
    var selected by remember { mutableStateOf<Message?>(null) }
    var confirmDelete by remember { mutableStateOf<Message?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var emoji by remember { mutableStateOf(false) }
    val context = LocalContext.current
    var viewing by remember { mutableStateOf<Message?>(null) }
    var forwarding by remember { mutableStateOf<List<Message>?>(null) }
    var pollEditor by remember { mutableStateOf(false) }
    val startCall = rememberStartCall()
    var searching by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var hit by remember { mutableStateOf(0) }
    val chosenIds = remember { androidx.compose.runtime.mutableStateListOf<String>() }
    var readersOf by remember { mutableStateOf<Message?>(null) }
    var confirmDeleteMany by remember { mutableStateOf(false) }
    var info by remember { mutableStateOf(false) }
    var pinnedList by remember { mutableStateOf<List<Message>>(emptyList()) }
    var pinnedIndex by remember { mutableStateOf(0) }
    LaunchedEffect(chatId) { pinnedList = runCatching { repo.pinned(chatId) }.getOrDefault(emptyList()) }
    var attachMenu by remember { mutableStateOf(false) }
    var commentsOf by remember { mutableStateOf<Message?>(null) }
    var chatComments by remember { mutableStateOf(false) }
    LaunchedEffect(chatId, chat?.isChannel) { if (chat?.isChannel == true) chatComments = runCatching { repo.chatRaw(chatId).optInt("comments") == 1 }.getOrDefault(false) }
    var sendMenu by remember { mutableStateOf(false) }
    var scheduling by remember { mutableStateOf(false) }
    var rewriting by remember { mutableStateOf(false) }
    var reportUser by remember { mutableStateOf<io.cipherion.app.data.User?>(null) }
    var effectPick by remember { mutableStateOf(false) }
    var ghostMode by remember { mutableStateOf(false) }
    val ghostReady = Season.halloweenOpen && ghostAllowed(chat?.kind)
    // Участники для @подсказок (compose-tools.js): только в группах и каналах.
    var members by remember { mutableStateOf<List<io.cipherion.app.data.MemberInfo>>(emptyList()) }
    LaunchedEffect(chatId, chat?.kind) { if (chat != null && chat.kind != "direct" && chat.kind != "saved") members = runCatching { repo.chatMembers(chatId) }.getOrDefault(emptyList()) }
    fun mentionIds(value: String): List<String> {
        val names = Regex("(^|[^\\w@])@([a-zA-Z0-9_]{3,32})").findAll(value).map { it.groupValues[2].lowercase() }.toSet()
        return members.filter { it.user.id != me && it.user.username?.lowercase() in names }.map { it.user.id }
    }
    var sel by remember { mutableStateOf(androidx.compose.ui.text.TextRange(text.length)) }
    // Enter на клавиатуре компьютера отправляет сообщение, Shift+Enter переносит строку.
    val enterSend = remember { arrayOf<() -> Unit>({}) }
    // Составляемое слово клавиатуры (composition) нужно отдавать полю обратно, иначе IME перезапускается на каждой букве.
    var composing by remember { mutableStateOf<Pair<String, androidx.compose.ui.text.TextRange>?>(null) }
    var liveAsk by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf(initialFiles.map { u -> u to (context.contentResolver.getType(u)?.let { it.startsWith("image/") || it.startsWith("video/") } == true) }) }
    val recorder = remember { io.cipherion.app.data.VoiceRecorder(context) }
    var recording by remember { mutableStateOf(false) }
    var recLevel by remember { mutableFloatStateOf(0f) }
    var recCancel by remember { mutableStateOf(false) }
    var cameraFile by remember { mutableStateOf<java.io.File?>(null) }
    var roundFile by remember { mutableStateOf<java.io.File?>(null) }
    // Кнопка у поля ввода: нажатие переключает «голосовое ↔ кружок», удержание — записывает (как в Telegram).
    var roundMode by remember { RoundModeState }
    var roundSession by remember { mutableStateOf<io.cipherion.app.media.RoundSession?>(null) }
    var miniApp by remember { mutableStateOf<io.cipherion.app.data.MiniAppLaunch?>(null) }
    val pickMedia = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(10)) { uris -> if (uris.isNotEmpty()) picked = uris.map { it to true } }
    val pickFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris -> if (uris.isNotEmpty()) picked = uris.map { it to false } }
    val takePhoto = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok -> cameraFile?.let { f -> if (ok) picked = listOf(android.net.Uri.fromFile(f) to true) } }
    val micPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) toast(context, "Удерживайте микрофон, чтобы записать голосовое") }
    var askLocation by remember { mutableStateOf(false) }
    var locating by remember { mutableStateOf(false) }
    val locationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r -> if (r.values.any { it }) askLocation = true else toast(context, "Разрешите доступ к геопозиции в настройках") }
    LaunchedEffect(recording) { while (recording) { recLevel = recorder.sample(); kotlinx.coroutines.delay(60) } }
    androidx.compose.runtime.DisposableEffect(Unit) { onDispose { recorder.stop(cancel = true); VoicePlayer.stop() } }
    val clipboard = LocalClipboardManager.current
    val haptics = LocalHapticFeedback.current

    BackHandler(onBack = onBack)
    if (askLocation) androidx.compose.material3.AlertDialog(onDismissRequest = { if (!locating) askLocation = false }, containerColor = MenuBg,
        title = { Text("Геопозиция", color = c.text) },
        text = { Text(if (locating) "Определяем геопозицию…" else "Координаты отправляются только в этот чат. В зашифрованных чатах они шифруются на вашем устройстве.", color = c.muted) },
        confirmButton = {
            androidx.compose.material3.TextButton(enabled = !locating, onClick = {
                locating = true
                scope.launch {
                    runCatching { io.cipherion.app.data.Geo.current(context) }
                        .onSuccess { loc -> if (loc == null) toast(context, "Не удалось определить геопозицию") else repo.sendLocation(chatId, loc.latitude, loc.longitude, loc.accuracy.toInt()) }
                        .onFailure { toast(context, humanError(it)) }
                    locating = false; askLocation = false
                }
            }) { Text("Отправить текущую", color = c.accent, fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = { androidx.compose.material3.TextButton(enabled = !locating, onClick = { askLocation = false; liveAsk = true }) { Text("Транслировать", color = c.accent) } })
    if (liveAsk) androidx.compose.material3.AlertDialog(onDismissRequest = { liveAsk = false }, containerColor = MenuBg,
        title = { Text("Трансляция геопозиции", color = c.text) },
        text = { Text("Собеседники увидят, как вы перемещаетесь, пока приложение открыто. Остановить можно в любой момент.", color = c.muted) },
        confirmButton = { Column { listOf(900 to "15 минут", 3600 to "1 час", 28800 to "8 часов").forEach { (secs, label) ->
            androidx.compose.material3.TextButton({ liveAsk = false; LiveLocation.start(context, chatId, secs) }) { Text(label, color = c.accent) } } } },
        dismissButton = { androidx.compose.material3.TextButton({ liveAsk = false }) { Text("Отмена", color = c.muted) } })
    LaunchedEffect(chatId) {
        repo.visibleChat = chatId
        repo.loadCachedMessages(chatId)
        runCatching { repo.loadMessages(chatId) }.onFailure { if (repo.messages.value[chatId].isNullOrEmpty()) error = humanError(it) }
        repo.markRead(chatId)
    }
    androidx.compose.runtime.DisposableEffect(chatId) { onDispose { if (repo.visibleChat == chatId) repo.visibleChat = null } }
    // Защита контента: система не даёт сделать снимок или запись экрана, меню не предлагает копировать и пересылать.
    val restricted = chat?.restricted == true
    androidx.compose.runtime.DisposableEffect(restricted) {
        contentRestricted = restricted
        onDispose { contentRestricted = false }
    }

    // Эффект сообщения виден на телефоне один раз (playNewEffects на сайте): старше 48 часов — без показа.
    LaunchedEffect(messages.lastOrNull()?.id) {
        val m = messages.lastOrNull { it.effect != null && it.state == SendState.SENT } ?: return@LaunchedEffect
        if (EffectsPlayed.was(context, m)) return@LaunchedEffect
        EffectsPlayed.mark(context, m)
        if (System.currentTimeMillis() - m.created < 48 * 3_600_000L) playEffect(m.effect!!)
    }
    // Новые сообщения внизу: держим ленту у последнего сообщения, если человек и так был внизу.
    val reversed = remember(messages) { messages.asReversed() }
    val prevNewest = remember(chatId) { arrayOf<String?>(null) }
    LaunchedEffect(messages.lastOrNull()?.id, messages.size) {
        // Сколько сообщений пришло с прошлого раза: если человек видел прежнее последнее — едем вниз,
        // даже когда пришло сразу несколько (альбом из фото сдвигает индексы).
        val was = prevNewest[0]?.let { id -> reversed.indexOfFirst { (it.clientId ?: it.id) == id } }?.takeIf { it >= 0 } ?: 0
        if (list.firstVisibleItemIndex <= was + 2) list.animateScrollToItem(0)
        prevNewest[0] = reversed.firstOrNull()?.let { it.clientId ?: it.id }
        messages.lastOrNull { it.userId != me && it.state == SendState.SENT }?.let { if (chat?.unread ?: 0 > 0) repo.markRead(chatId, it.id) }
    }
    val nearTop by remember { derivedStateOf { list.layoutInfo.visibleItemsInfo.lastOrNull()?.index?.let { it >= reversed.size - 5 } ?: false } }
    LaunchedEffect(nearTop) { if (nearTop && olderMap[chatId] == true) runCatching { repo.loadOlder(chatId) } }
    val showDown by remember { derivedStateOf { list.firstVisibleItemIndex > 3 } }
    // Поиск в переписке, как «Поиск в переписке» на сайте: по уже расшифрованному тексту на телефоне.
    val matches = remember(reversed, query, searching) {
        val q = query.trim().lowercase()
        if (!searching || q.length < 2) emptyList() else reversed.filter { !it.deleted && !it.locked && it.kind != "location" && it.body.lowercase().contains(q) }.map { it.id }
    }
    val currentHit = matches.getOrNull(hit.coerceIn(0, (matches.size - 1).coerceAtLeast(0)))
    LaunchedEffect(currentHit) { currentHit?.let { id -> reversed.indexOfFirst { it.id == id }.takeIf { it >= 0 }?.let { list.animateScrollToItem(it) } } }
    LaunchedEffect(searching, query) {
        if (!searching || query.trim().length < 2) return@LaunchedEffect
        kotlinx.coroutines.delay(400)
        // Догружаем историю (до 6000 сообщений, как сайт), чтобы искать и в старых сообщениях.
        var pages = 0
        while (pages < 100 && repo.hasOlder.value[chatId] == true) { if (runCatching { repo.loadOlder(chatId) }.isFailure) break; pages++ }
    }
    val selecting = chosenIds.isNotEmpty()
    BackHandler(enabled = selecting || searching) { if (selecting) chosenIds.clear() else { searching = false; query = "" } }

    val wallSettings by repo.settings.collectAsState()
    Box(Modifier.fillMaxSize().ambient(c)) {
    ChatWallpaper(remember(wallSettings, chatId) { wallpaperValue(wallSettings, chatId) })
    val goo = remember(chatId) { GooField() }
    val backdrop = rememberBackdrop()
    var headerH by remember { mutableStateOf(0) }
    var composerH by remember { mutableStateOf(0) }
    val dens = androidx.compose.ui.platform.LocalDensity.current
    val headerDp = with(dens) { headerH.toDp() }
    val composerDp = with(dens) { composerH.toDp() }
    androidx.compose.runtime.CompositionLocalProvider(LocalGoo provides goo) {
    // Лента идёт под шапкой и полем ввода: острова плавают над сообщениями и сливаются с ними.
    Box(Modifier.fillMaxSize().imePadding()) {
        GooLayer(goo, c.glass.copy(alpha = c.glass.alpha * .5f), c.hairline, Color.Transparent, Modifier.fillMaxSize())
        androidx.compose.runtime.CompositionLocalProvider(LocalBackdrop provides backdrop) {
        Column(Modifier.align(Alignment.TopCenter).fillMaxWidth().zIndex(2f).onSizeChanged { headerH = it.height }) {
        if (selecting) {
            val chosen = messages.filter { it.id in chosenIds }
            val canDel = chosen.isNotEmpty() && chosen.all { m -> !m.deleted && (if (chat?.isChannel == true) chat.canDelete else (m.userId == me || chat?.canDelete == true)) }
            Row(Modifier.fillMaxWidth().statusBarsPadding().padding(8.dp).height(56.dp).glass(RoundedCornerShape(28.dp), c).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(44.dp).clip(CircleShape).clickable { chosenIds.clear() }, contentAlignment = Alignment.Center) { Icon(Icons.Default.Close, "Отменить выбор", tint = c.text) }
                Text("Выбрано: ${chosenIds.size}", color = c.text, fontSize = 17.sp, fontWeight = FontWeight(650), modifier = Modifier.weight(1f).padding(start = 6.dp))
                if (!restricted) Box(Modifier.size(44.dp).clip(CircleShape).clickable {
                    clipboard.setText(AnnotatedString(chosen.filter { it.body.isNotBlank() && !it.locked && it.kind == "text" }.joinToString("\n\n") { it.body })); chosenIds.clear(); toast(context, "Скопировано")
                }, contentAlignment = Alignment.Center) { Icon(Icons.Default.ContentCopy, "Копировать", tint = c.text) }
                if (!restricted) Box(Modifier.size(44.dp).clip(CircleShape).clickable { forwarding = chosen.filter { it.state == SendState.SENT && !it.deleted && !it.locked }; chosenIds.clear() }, contentAlignment = Alignment.Center) {
                    Icon(Icons.AutoMirrored.Outlined.Forward, "Переслать", tint = c.text)
                }
                if (canDel) Box(Modifier.size(44.dp).clip(CircleShape).clickable { confirmDeleteMany = true }, contentAlignment = Alignment.Center) { Icon(Icons.Default.Delete, "Удалить", tint = c.danger) }
            }
        } else if (searching) {
            Row(Modifier.fillMaxWidth().statusBarsPadding().padding(8.dp).height(56.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(56.dp).glass(CircleShape, c).clickable { searching = false; query = "" }, contentAlignment = Alignment.Center) { Icon(Icons.Default.Close, "Закрыть поиск", tint = c.text) }
                Row(Modifier.padding(start = 8.dp).weight(1f).height(56.dp).glass(RoundedCornerShape(28.dp), c).padding(start = 18.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.weight(1f)) {
                        if (query.isEmpty()) Text("Поиск в переписке", color = c.muted, fontSize = 16.sp)
                        BasicTextField(query, { query = it.take(80); hit = 0 }, singleLine = true, textStyle = TextStyle(color = c.text, fontSize = 16.sp), cursorBrush = SolidColor(c.accent), modifier = Modifier.fillMaxWidth())
                    }
                    if (query.trim().length >= 2) Text(if (matches.isEmpty()) "0" else "${hit.coerceAtMost(matches.size - 1) + 1}/${matches.size}", color = c.muted, fontSize = 13.sp)
                    Box(Modifier.size(40.dp).clip(CircleShape).clickable(enabled = matches.isNotEmpty()) { hit = (hit + 1).coerceAtMost(matches.size - 1) }, contentAlignment = Alignment.Center) { Icon(Icons.Filled.KeyboardArrowUp, "Раньше", tint = c.text) }
                    Box(Modifier.size(40.dp).clip(CircleShape).clickable(enabled = matches.isNotEmpty()) { hit = (hit - 1).coerceAtLeast(0) }, contentAlignment = Alignment.Center) { Icon(Icons.Filled.KeyboardArrowDown, "Позже", tint = c.text) }
                }
            }
        } else {
        // Шапка: три стеклянных острова (.pill-head) — «назад», имя со статусом, аватар.
        Box(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 8.dp, vertical = 8.dp).height(56.dp)) {
            Box(Modifier.size(56.dp).liquidPress().gooBlob("back", 28.dp, island = true).glass(CircleShape, c).clickable(interactionSource = null, indication = null, onClick = onBack), contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBackIos, "Назад", tint = c.text, modifier = Modifier.padding(start = 6.dp).size(22.dp))
            }
            if (chat != null) {
                val typing = typingMap[chatId]?.takeIf { System.currentTimeMillis() - it.second < 6000 }
                val sub = when {
                    typing != null -> if (chat.kind == "direct") "печатает…" else "${typing.first} печатает…"
                    chat.kind == "saved" -> "заметки для себя"
                    chat.kind == "direct" -> chat.peer(me)?.let { if (it.bot) "бот" else lastSeen(it.online, it.lastSeen) } ?: ""
                    else -> members(chat.memberCount, chat.isChannel)
                }
                Column(Modifier.align(Alignment.Center).padding(start = 64.dp, end = if (chat.kind == "group" || chat.kind == "direct" && chat.peer(me)?.bot != true) 116.dp else 64.dp).widthIn(min = 150.dp, max = 250.dp).height(56.dp).gooBlob("title", 28.dp, island = true).glass(RoundedCornerShape(28.dp), c).clickable { info = true }.padding(horizontal = 28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(chat.title, color = c.text, fontWeight = FontWeight(650), fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, lineHeight = 20.sp, modifier = Modifier.weight(1f, fill = false))
                        NameBadges(chat, 16.dp)
                    }
                    if (sub.isNotEmpty()) Text(sub, color = if (typing != null || sub == "в сети") c.accent else c.muted, fontSize = 13.sp, maxLines = 1, lineHeight = 16.sp)
                }
                Box(Modifier.align(Alignment.CenterEnd).size(56.dp).gooBlob("ava", 28.dp, island = true).glass(CircleShape, c).clickable { info = true }, contentAlignment = Alignment.Center) {
                    Avatar(chat.title, chat.avatar, 48.dp, saved = chat.kind == "saved")
                }
                // Звонок: та же кнопка с трубкой, что в шапке чата на сайте.
                if (chat.kind == "group" || chat.kind == "direct" && chat.peer(me)?.bot != true)
                    Box(Modifier.align(Alignment.CenterEnd).padding(end = 62.dp).size(48.dp).liquidPress().gooBlob("call", 24.dp, island = true).glass(CircleShape, c).clickable(interactionSource = null, indication = null) { startCall(chat, false) }, contentAlignment = Alignment.Center) {
                        Icon(Icons.Outlined.Call, "Позвонить", tint = c.text, modifier = Modifier.size(22.dp))
                    }
            }
        }

        }
        // Закреплённые сообщения (.pinned-bar): касание — к сообщению и к следующему закреплённому.
        if (pinnedList.isNotEmpty()) {
            val idx = pinnedIndex.coerceIn(0, pinnedList.lastIndex)
            val pm = pinnedList[idx]
            Row(Modifier.padding(horizontal = 8.dp).padding(bottom = 4.dp).fillMaxWidth().glass(RoundedCornerShape(18.dp), c, shadow = false).clickable {
                val pos = reversed.indexOfFirst { it.id == pm.id }
                if (pos >= 0) scope.launch { list.animateScrollToItem(pos) }
                pinnedIndex = (idx + 1) % pinnedList.size
            }.padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(3.dp).height(32.dp).clip(RoundedCornerShape(2.dp)).background(c.accent))
                Column(Modifier.weight(1f).padding(start = 10.dp)) {
                    Text("Закреплённое сообщение" + if (pinnedList.size > 1) " #${pinnedList.size - idx}" else "", color = c.accent, fontSize = 13.sp, fontWeight = FontWeight(650))
                    Text(pm.preview.replace('\n', ' '), color = c.text, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Icon(Icons.Outlined.PushPin, null, tint = c.muted, modifier = Modifier.size(18.dp))
            }
        }

        }
        }

        Box(Modifier.fillMaxSize().backdropSource(backdrop)) {
            val tracker = remember(chatId) { EnterTracker() }
            tracker.update(reversed.asReversed().map { it.clientId ?: it.id })
            LazyColumn(state = list, reverseLayout = true, verticalArrangement = Arrangement.Top, modifier = Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(top = headerDp + 14.dp, bottom = composerDp + 22.dp)) {
                itemsIndexed(reversed, key = { _, m -> m.clientId ?: m.id }) { i, m ->
                    val older = reversed.getOrNull(i + 1)
                    val newer = reversed.getOrNull(i - 1)
                    val mine = m.userId == me
                    fun grouped(a: Message?, b: Message) = a != null && a.userId == b.userId && sameDay(a.created, b.created) && kotlin.math.abs(a.created - b.created) < 5 * 60_000
                    val newDay = older == null || !sameDay(older.created, m.created)
                    val enter = remember(m.clientId ?: m.id) { tracker.take(m.clientId ?: m.id) }
                    Column(Modifier.enterMotion(enter, own = mine).padding(top = if (newDay) 0.dp else if (grouped(older, m)) 3.dp else 9.dp)) {
                        if (newDay) DayChip(m.created)
                        val replied = m.replyTo?.let { id -> messages.firstOrNull { it.id == id } }
                        Bubble(m, mine, chat, me, replied, first = newDay || !grouped(older, m), tail = !grouped(newer, m),
                            onLong = { haptics.performHapticFeedback(HapticFeedbackType.LongPress); if (selecting) { if (m.id in chosenIds) chosenIds.remove(m.id) else chosenIds.add(m.id) } else selected = m },
                            highlight = m.id == currentHit || m.id in chosenIds,
                            onTap = if (selecting) ({ if (m.state == SendState.SENT) { if (m.id in chosenIds) chosenIds.remove(m.id) else chosenIds.add(m.id) } })
                                else stickerEffect(m.sticker?.id ?: m.body).takeIf { m.kind == "sticker" && repo.settings.value.optBoolean("profileEffects", true) }?.let { e -> { stickerBurst(e) } },
                            onSwipeReply = { if (m.state == SendState.SENT && !m.deleted) { replyTo = m; editing = null } },
                            onRetry = { repo.retry(m) }, onOpenMedia = { viewing = it }, onComments = if (chatComments) ({ commentsOf = it }) else null)
                    }
                }
            }
            if (messages.isEmpty()) Text("Здесь пока нет сообщений", color = c.text, fontSize = 13.sp, modifier = Modifier.align(Alignment.Center).glass(RoundedCornerShape(50), c, shadow = false).padding(14.dp, 7.dp))
            if (showDown) Box(Modifier.align(Alignment.BottomEnd).padding(end = 14.dp, bottom = composerDp + 14.dp).size(40.dp).liquidPress().glass(RoundedCornerShape(16.dp), c).clickable { scope.launch { list.animateScrollToItem(0) } },
                contentAlignment = Alignment.Center) { Icon(Icons.Filled.KeyboardArrowDown, "Вниз", tint = c.accent) }
            error?.let { e ->
                Text(e, color = Color.White, modifier = Modifier.align(Alignment.TopCenter).padding(top = headerDp + 8.dp).background(c.danger, RoundedCornerShape(14.dp)).clickable { error = null }.padding(12.dp, 6.dp))
            }
            roundSession?.let { RoundHoldOverlay(it, recCancel) }
        }

        // Поле ввода (.composer): «+», стеклянное поле со смайликом, микрофон / отправка.
        androidx.compose.runtime.CompositionLocalProvider(LocalBackdrop provides backdrop) {
        if (chat?.canPost != false) {
            Column(Modifier.align(Alignment.BottomCenter).zIndex(2f).onSizeChanged { composerH = it.height }.fillMaxWidth().navigationBarsPadding().padding(start = 8.dp, end = 8.dp, top = 4.dp, bottom = 8.dp)) {
                val bar = editing?.let { "Редактирование" to it } ?: replyTo?.let { (it.author?.name ?: "Ответ") to it }
                if (bar != null) Row(Modifier.padding(bottom = 6.dp).fillMaxWidth().glass(RoundedCornerShape(18.dp), c, shadow = false).padding(start = 12.dp, top = 6.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Icon(if (editing != null) Icons.Outlined.Edit else Icons.AutoMirrored.Outlined.Reply, null, tint = c.accent, modifier = Modifier.size(20.dp))
                    Box(Modifier.padding(horizontal = 10.dp).width(3.dp).height(32.dp).clip(RoundedCornerShape(2.dp)).background(c.accent))
                    Column(Modifier.weight(1f)) {
                        Text(bar.first, color = c.accent, fontWeight = FontWeight(650), fontSize = 13.sp)
                        Text(bar.second.preview, color = c.text, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 14.sp)
                    }
                    Box(Modifier.size(40.dp).clip(CircleShape).clickable { if (editing != null) text = ""; replyTo = null; editing = null }, contentAlignment = Alignment.Center) {
                        Icon(Icons.Outlined.Close, "Отменить", tint = c.muted, modifier = Modifier.size(20.dp))
                    }
                }
                val mentionMatch = if (members.isEmpty() || !sel.collapsed || sel.end > text.length) null
                    else Regex("(^|\\s)@([a-zA-Z0-9_]{0,32})$").find(text.substring(0, sel.end))
                val mentionOptions = mentionMatch?.let { mm ->
                    val q = mm.groupValues[2].lowercase()
                    members.filter { it.user.id != me && it.user.username != null && it.role != "banned" && (it.user.username!!.lowercase().startsWith(q) || it.user.name.lowercase().contains(q)) }.take(8)
                }.orEmpty()
                if (mentionOptions.isNotEmpty()) Column(Modifier.padding(bottom = 6.dp).fillMaxWidth().heightIn(max = 240.dp).glass(RoundedCornerShape(18.dp), c, shadow = false).verticalScroll(rememberScrollState()).padding(4.dp)) {
                    mentionOptions.forEach { mem ->
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable {
                            val end = sel.end; val start = end - mentionMatch!!.groupValues[2].length - 1
                            val insert = "@" + mem.user.username + " "
                            text = text.substring(0, start) + insert + text.substring(end)
                            sel = androidx.compose.ui.text.TextRange(start + insert.length)
                        }.padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Avatar(mem.user.name, mem.user.avatar, 34.dp)
                            Column(Modifier.padding(start = 10.dp)) {
                                Text(mem.user.name, color = c.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                                Text("@" + mem.user.username, color = c.muted, fontSize = 12.sp, maxLines = 1)
                            }
                        }
                    }
                }
                if (!sel.collapsed && sel.end <= text.length) FormatBar { mark ->
                    val a = minOf(sel.start, sel.end); val b = maxOf(sel.start, sel.end)
                    text = text.substring(0, a) + mark + text.substring(a, b) + mark + text.substring(b)
                    sel = androidx.compose.ui.text.TextRange(b + mark.length * 2)
                }
                if (emoji) EmojiStickerPanel(onEmoji = { text += it }) { st ->
                    emoji = false
                    scope.launch { runCatching { repo.sendSticker(chatId, st.id) }.onFailure { error = humanError(it) } }
                }
                miniApp?.let { l -> MiniAppScreen(l) { miniApp = null } }
                cameraFile?.let { target -> CameraShot(target, onClose = { cameraFile = null }) { f -> cameraFile = null; picked = listOf(android.net.Uri.fromFile(f) to true) } }
                roundFile?.let { target -> RoundRecorder(target, onClose = { roundFile = null }) { f ->
                    roundFile = null
                    repo.sendFile(chatId, io.cipherion.app.data.Outgoing(f, "video/mp4", f.name), "round", replyTo = replyTo?.id); replyTo = null
                } }
                if (attachMenu) Row(Modifier.padding(bottom = 6.dp).fillMaxWidth().glass(RoundedCornerShape(22.dp), c, shadow = false).horizontalScroll(rememberScrollState()).padding(8.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                    AttachItem(Icons.Outlined.Image, "Фото и видео") { attachMenu = false; pickMedia.launch(androidx.activity.result.PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)) }
                    AttachItem(Icons.Outlined.PhotoCamera, "Камера") { attachMenu = false; cameraFile = repo.media.fileFor("photo-${System.currentTimeMillis()}.jpg") }
                    AttachItem(Icons.Outlined.Videocam, "Кружок") { attachMenu = false; roundFile = repo.media.fileFor("round-${System.currentTimeMillis()}.mp4") }
                    AttachItem(Icons.Outlined.AttachFile, "Файл") { attachMenu = false; pickFile.launch(arrayOf("*/*")) }
                    AttachItem(Icons.Outlined.Poll, "Опрос") { attachMenu = false; pollEditor = true }
                    if (ghostReady) AttachItem(Icons.Outlined.Celebration, "Игра 🍬") { attachMenu = false; scope.launch { runCatching { repo.sendTreat(chatId) }.onFailure { error = humanError(it) } } }
                    AttachItem(Icons.Outlined.LocationOn, "Геопозиция") {
                        attachMenu = false
                        askLocation = true
                    }
                }
                chat?.botMenu?.let { (bot, label) ->
                    Row(Modifier.padding(bottom = 6.dp).clip(RoundedCornerShape(18.dp)).glass(RoundedCornerShape(18.dp), c)
                        .clickable { scope.launch { runCatching { miniApp = repo.launchMiniApp(bot, chat = chatId) }.onFailure { error = humanError(it) } } }
                        .padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.SmartToy, null, tint = c.accent, modifier = Modifier.size(18.dp))
                        Text(label, color = c.text, fontSize = 14.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(start = 8.dp))
                    }
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Box(Modifier.size(48.dp).liquidPress().gooBlob("plus", 24.dp, island = true).glass(CircleShape, c).clickable(interactionSource = null, indication = null) { attachMenu = !attachMenu; emoji = false }, contentAlignment = Alignment.Center) {
                        Icon(Icons.Outlined.Add, "Прикрепить", tint = c.text, modifier = Modifier.size(26.dp))
                    }
                    if (recording) Row(Modifier.weight(1f).height(48.dp).gooBlob("field", 24.dp, island = true).glass(RoundedCornerShape(24.dp), c).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(10.dp).clip(CircleShape).background(c.danger))
                        var secs by remember { mutableStateOf(0L) }
                        LaunchedEffect(Unit) { while (true) { secs = roundSession?.let { it.elapsedMs / 1000 } ?: ((System.currentTimeMillis() - recorder.started) / 1000); kotlinx.coroutines.delay(250) } }
                        Text("%d:%02d".format(secs / 60, secs % 60), color = c.text, fontSize = 15.sp, modifier = Modifier.padding(start = 10.dp))
                        Text(if (recCancel) "Отпустите — запись удалится" else "‹ Влево — отмена", color = if (recCancel) c.danger else c.muted, fontSize = 13.sp, textAlign = androidx.compose.ui.text.style.TextAlign.End, modifier = Modifier.weight(1f))
                    } else
                    Row(Modifier.weight(1f).heightIn(min = 48.dp).gooBlob("field", 24.dp, island = true).glass(RoundedCornerShape(24.dp), c).padding(start = 15.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f).padding(vertical = 12.dp)) {
                            if (text.isEmpty()) Text(if (chat?.isChannel == true) "Публикация" else "Сообщение", color = c.muted, fontSize = 16.sp)
                            BasicTextField(androidx.compose.ui.text.input.TextFieldValue(text, sel.let { androidx.compose.ui.text.TextRange(it.start.coerceAtMost(text.length), it.end.coerceAtMost(text.length)) },
                                    composing?.takeIf { it.first == text }?.second),
                                { v -> val changed = v.text != text; text = v.text; sel = v.selection; composing = v.composition?.let { v.text to it }; if (changed && v.text.isNotBlank()) repo.typing(chatId) }, textStyle = TextStyle(color = c.text, fontSize = 16.sp),
                                cursorBrush = SolidColor(c.accent), maxLines = 6, modifier = Modifier.fillMaxWidth().onPreviewKeyEvent { e ->
                                    if (e.key == androidx.compose.ui.input.key.Key.Enter && !e.isShiftPressed && !e.isCtrlPressed && composing == null) {
                                        if (e.type == androidx.compose.ui.input.key.KeyEventType.KeyDown) enterSend[0](); true
                                    } else false
                                })
                        }
                        if (ghostReady && editing == null) Box(Modifier.size(40.dp).clip(CircleShape).background(if (ghostMode) c.accent.copy(alpha = .22f) else Color.Transparent)
                            .clickable { ghostMode = !ghostMode; toast(context, if (ghostMode) "Призрачный режим: сообщение исчезнет через минуту после прочтения" else "Призрачный режим выключен") }, contentAlignment = Alignment.Center) {
                            Text("👻", fontSize = 20.sp, modifier = Modifier.alpha(if (ghostMode) 1f else .55f))
                        }
                        Box(Modifier.size(40.dp).liquidPress().clip(CircleShape).clickable(interactionSource = null, indication = null) { emoji = !emoji }, contentAlignment = Alignment.Center) {
                            Icon(if (emoji) Icons.Outlined.Keyboard else Icons.Outlined.EmojiEmotions, "Эмодзи", tint = c.muted, modifier = Modifier.size(24.dp))
                        }
                    }
                    val canSend = text.isNotBlank()
                    val scale by animateFloatAsState(if (canSend) 1f else 0.85f, label = "send")
                    enterSend[0] = {
                        val value = text.trim()
                        if (value.isNotEmpty()) {
                            val e = editing
                            if (e != null) scope.launch { runCatching { repo.edit(e, value) }.onFailure { error = humanError(it) } }
                            else repo.send(chatId, value, replyTo?.id, mentions = mentionIds(value), ghost = ghostMode && ghostReady)
                            text = ""; replyTo = null; editing = null; emoji = false
                            scope.launch { list.animateScrollToItem(0) }
                        }
                    }
                    val sendMod = if (canSend) Modifier.combinedClickable(onLongClick = { if (editing == null) sendMenu = true }) {
                        val value = text.trim()
                        val e = editing
                        if (e != null) scope.launch { runCatching { repo.edit(e, value) }.onFailure { error = humanError(it) } }
                        else repo.send(chatId, value, replyTo?.id, mentions = mentionIds(value), ghost = ghostMode && ghostReady)
                        text = ""; replyTo = null; editing = null; emoji = false
                        scope.launch { list.animateScrollToItem(0) }
                    } else Modifier.pointerInput(Unit) {
                        // Нажать — сменить голосовое на кружок и обратно; удерживать — запись, отпустить — отправить,
                        // увести палец влево — отменить (как на сайте и в Telegram).
                        awaitEachGesture {
                            val down = awaitFirstDown()
                            val held = withTimeoutOrNull(260) { while (true) { val ev = awaitPointerEvent(); if (ev.changes.none { it.id == down.id && it.pressed }) break } } == null
                            if (!held) {
                                roundMode = !roundMode
                                toast(context, if (roundMode) "Кружок: удерживайте, чтобы записать" else "Голосовое: удерживайте, чтобы записать")
                                return@awaitEachGesture
                            }
                            val round = roundMode
                            var session: io.cipherion.app.media.RoundSession? = null
                            if (round) {
                                session = io.cipherion.app.media.RoundSession(repo.media.fileFor("round-${System.currentTimeMillis()}.mp4")).also { it.start() }
                                roundSession = session
                            } else if (runCatching { recorder.start() }.isFailure) { toast(context, "Не удалось включить микрофон"); return@awaitEachGesture }
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            recording = true; recCancel = false
                            while (true) {
                                val ev = withTimeoutOrNull(100) { awaitPointerEvent() }
                                if (session != null && session.elapsedMs >= 60_000) break
                                if (session?.cam?.failed != null) { recCancel = true; break }
                                if (ev == null) continue
                                val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                // Кнопка растягивается за пальцем (жидкое стекло), поэтому смещение в её координатах меньше реального.
                                recCancel = ch.position.x - down.position.x < -size.width * 1.5f
                                if (!ch.pressed) break
                            }
                            recording = false
                            if (session != null) {
                                val cancel = recCancel
                                val failed = session.cam.failed
                                roundSession = null
                                scope.launch {
                                    val f = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { session.finish(cancel) }
                                    when {
                                        f != null -> { repo.sendFile(chatId, io.cipherion.app.data.Outgoing(f, "video/mp4", f.name), "round", replyTo = replyTo?.id); replyTo = null }
                                        failed != null -> toast(context, failed)
                                        !cancel -> toast(context, "Слишком короткий кружок")
                                    }
                                }
                                return@awaitEachGesture
                            }
                            val result = recorder.stop(cancel = recCancel)
                            if (result != null) repo.sendFile(chatId, io.cipherion.app.data.Outgoing(result.first, recorder.mime, result.first.name), "voice", replyTo = replyTo?.id, wave = result.second).also { replyTo = null }
                            else if (!recCancel) toast(context, "Слишком короткая запись")
                        }
                    }
                    Box(Modifier.size(48.dp).liquidPress(big = !canSend, solid = canSend || recording).then(if (canSend) Modifier.clip(CircleShape).background(Brush.linearGradient(listOf(Color(0xFF9BE3C4), c.accent, Color(0xFF5FB592))))
                        else if (recording) Modifier.clip(CircleShape).background(c.danger) else Modifier.glass(CircleShape, c)).gooBlob("send", 24.dp, island = true).then(sendMod), contentAlignment = Alignment.Center) {
                        if (canSend) Icon(if (editing != null) Icons.Default.Check else Icons.Default.ArrowUpward, "Отправить", tint = c.onAccent, modifier = Modifier.size((24 * scale).dp))
                        else androidx.compose.animation.Crossfade(roundMode, label = "micRound") { r ->
                            if (r) Icon(Icons.Outlined.Videocam, "Кружок — удерживайте, нажмите для голосового", tint = if (recording) Color.White else c.text, modifier = Modifier.size(25.dp))
                            else Icon(Icons.Outlined.Mic, "Голосовое — удерживайте, нажмите для кружка", tint = if (recording) Color.White else c.text, modifier = Modifier.size((25 * (1f + recLevel * .25f)).dp))
                        }
                    }
                }
            }
        } else {
            Box(Modifier.align(Alignment.BottomCenter).zIndex(2f).onSizeChanged { composerH = it.height }.fillMaxWidth().navigationBarsPadding().padding(8.dp).height(48.dp).gooBlob("ro", 24.dp, island = true).glass(RoundedCornerShape(24.dp), c), contentAlignment = Alignment.Center) {
                Text(if (chat.isChannel) "Только администраторы публикуют в канале" else "Отправка сообщений недоступна", color = c.muted, fontSize = 14.sp)
            }
        }
        }
    }
    }
    }

    viewing?.let { m -> MediaViewer(m, remember(messages) { messages.filter { (it.kind == "photo" || it.kind == "video") && !it.deleted && !it.locked && (it.mediaId != null || it.localPath != null) } }) { viewing = null } }
    if (picked.isNotEmpty()) AttachPreview(picked, initialCaption = text, onDismiss = { picked = emptyList() }) { items, caption ->
        picked = emptyList(); text = ""
        scope.launch {
            items.forEachIndexed { i, (uri, visual) ->
                runCatching {
                    val type = context.contentResolver.getType(uri) ?: (if (uri.scheme == "file") "image/jpeg" else "")
                    val photo = visual && type.startsWith("image/") && type != "image/gif"
                    val out = repo.media.prepare(uri, asPhoto = photo)
                    val kind = when { photo -> "photo"; visual && out.type.startsWith("video/") -> "video"; visual && out.type.startsWith("image/") -> "photo"; else -> "file" }
                    repo.sendFile(chatId, out, kind, caption = if (i == 0) caption else "", replyTo = if (i == 0) replyTo?.id else null)
                }.onFailure { error = humanError(it) }
            }
            replyTo = null
            list.animateScrollToItem(0)
        }
    }

    // Меню сообщения
    selected?.let { m ->
        val mine = m.userId == me
        AlertDialog(
            onDismissRequest = { selected = null },
            confirmButton = {}, containerColor = MenuBg,
            text = {
                Column {
                    if (m.state == SendState.SENT && !m.deleted) Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        quickReactions.forEach { e ->
                            Text(e, fontSize = 26.sp, modifier = Modifier.clip(CircleShape).background(if (m.myReaction == e) c.accent.copy(alpha = .25f) else Color.Transparent)
                                .clickable { selected = null; scope.launch { runCatching { repo.react(m, e) }.onFailure { error = humanError(it) } } }.padding(4.dp))
                        }
                    }
                    val sent = m.state == SendState.SENT && !m.deleted
                    val channel = chat?.isChannel == true
                    MenuItem(Icons.AutoMirrored.Filled.Reply, "Ответить", sent && chat?.canPost != false) { replyTo = m; editing = null; selected = null }
                    MenuItem(Icons.Default.ContentCopy, "Копировать текст", !restricted && m.body.isNotBlank() && !m.locked && m.kind != "sticker") { clipboard.setText(AnnotatedString(m.body)); selected = null }
                    MenuItem(Icons.AutoMirrored.Outlined.Forward, "Переслать", sent && !m.locked && !restricted) { forwarding = listOf(m); selected = null }
                    MenuItem(Icons.Outlined.PushPin, if (m.pinned) "Открепить" else "Закрепить", sent && (!channel || chat?.canPin == true)) {
                        selected = null; scope.launch { runCatching { repo.pinMessage(m, !m.pinned); pinnedList = repo.pinned(chatId) }.onFailure { error = humanError(it) } }
                    }
                    MenuItem(Icons.Default.Edit, "Изменить", sent && !m.locked && (if (channel) chat?.canEdit == true else mine) && (m.kind == "text" || m.body.isNotBlank() || m.mediaId != null)) { editing = m; replyTo = null; text = m.body; selected = null }
                    MenuItem(Icons.Default.Delete, "Удалить", !m.deleted && (if (channel) chat?.canDelete == true else (mine || chat?.canDelete == true)), c.danger) { confirmDelete = m; selected = null }
                    MenuItem(Icons.Outlined.CheckCircleOutline, "Выбрать", sent) { chosenIds.clear(); chosenIds.add(m.id); selected = null }
                    MenuItem(Icons.Outlined.Visibility, "Кто прочитал", sent && mine && chat?.kind == "group") { readersOf = m; selected = null }
                    MenuItem(Icons.Outlined.ChatBubbleOutline, "Комментарии", sent && chat?.isChannel == true && chatComments) { commentsOf = m; selected = null }
                    MenuItem(Icons.Outlined.Subtitles, "Расшифровать", sent && (m.kind == "voice" || m.kind == "round")) {
                        selected = null; scope.launch { runCatching { repo.transcribe(m) }.onSuccess { t -> toast(context, t.ifBlank { "Речь не распознана" }); runCatching { repo.loadMessages(chatId) } }.onFailure { error = humanError(it) } }
                    }
                    MenuItem(Icons.Outlined.LocationOff, "Остановить трансляцию", sent && mine && m.kind == "location" && m.liveUntil > System.currentTimeMillis()) {
                        selected = null; LiveLocation.stop(m.id)
                    }
                    MenuItem(Icons.Outlined.Flag, "Пожаловаться", sent && !mine && m.author != null && chat?.kind != "saved", c.danger) { reportUser = m.author; selected = null }
                }
            },
        )
    }
    commentsOf?.let { p -> if (chat != null) CommentsScreen(p, chat) { commentsOf = null } }
    reportUser?.let { u -> ReportDialog(u.id, u.name) { reportUser = null } }
    if (sendMenu) AlertDialog(onDismissRequest = { sendMenu = false }, containerColor = MenuBg, confirmButton = {}, text = {
        Column {
            MenuItem(Icons.Default.Schedule, "Отправить позже", true) { sendMenu = false; scheduling = true }
            MenuItem(Icons.Outlined.AutoAwesome, "Переписать с AI", true) { sendMenu = false; rewriting = true }
            MenuItem(Icons.Outlined.Celebration, "Отправить с эффектом", true) { sendMenu = false; effectPick = true }
            MenuItem(Icons.Outlined.FormatBold, "Форматирование: выделите текст", true) { sendMenu = false; sel = androidx.compose.ui.text.TextRange(0, text.length) }
        }
    })
    if (effectPick) AlertDialog(onDismissRequest = { effectPick = false }, containerColor = MenuBg, confirmButton = {},
        title = { Text("Эффект сообщения", color = c.text) },
        text = {
            Column {
                MessageEffects.forEach { (key, label, symbols) ->
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable {
                        effectPick = false
                        val value = text.trim()
                        if (value.isNotEmpty()) { repo.send(chatId, value, replyTo?.id, mentions = mentionIds(value), effect = key)?.let { EffectsPlayed.markId(context, it) }; text = ""; replyTo = null; playEffect(key) }
                    }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(symbols.first(), fontSize = 24.sp); Text(label, color = c.text, fontSize = 16.sp, modifier = Modifier.padding(start = 12.dp))
                    }
                }
            }
        })
    if (scheduling) ScheduleDialog(onClose = { scheduling = false }) { due ->
        val value = text.trim(); scheduling = false
        scope.launch { runCatching { repo.schedule(chatId, value, due) }.onSuccess { text = ""; toast(context, "Сообщение будет отправлено " + dayLabel(due).lowercase() + " в " + time(due)) }.onFailure { error = humanError(it) } }
    }
    if (rewriting) RewriteDialog(text, onClose = { rewriting = false }) { text = it; sel = androidx.compose.ui.text.TextRange(it.length); rewriting = false }
    forwarding?.let { list -> ForwardPicker(list, onClose = { forwarding = null }) { toast(context, it) } }
    if (pollEditor) PollEditor(chatId) { pollEditor = false }
    if (info && chat != null) ChatInfoScreen(chat, onClose = { info = false }, onGone = { info = false; onBack() }, onSearch = { info = false; searching = true })
    readersOf?.let { m -> ReadersDialog(m) { readersOf = null } }
    if (confirmDeleteMany) AlertDialog(onDismissRequest = { confirmDeleteMany = false }, containerColor = MenuBg,
        title = { Text("Удалить сообщения: ${chosenIds.size}?") }, text = { Text("Сообщения удалятся у всех участников чата.") },
        confirmButton = { TextButton({
            confirmDeleteMany = false
            val doomed = messages.filter { it.id in chosenIds }; chosenIds.clear()
            scope.launch { doomed.forEach { m -> runCatching { repo.delete(m) }.onFailure { error = humanError(it) } } }
        }) { Text("Удалить", color = c.danger) } },
        dismissButton = { TextButton({ confirmDeleteMany = false }) { Text("Отмена") } })

    confirmDelete?.let { m ->
        AlertDialog(onDismissRequest = { confirmDelete = null }, containerColor = MenuBg,
            title = { Text("Удалить сообщение?") }, text = { Text("Сообщение удалится у всех участников чата.") },
            confirmButton = { TextButton({ confirmDelete = null; scope.launch { runCatching { repo.delete(m) }.onFailure { error = humanError(it) } } }) { Text("Удалить", color = c.danger) } },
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
    Box(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 8.dp), contentAlignment = Alignment.Center) {
        Text(dayLabel(ms), color = c.text, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.2.sp,
            modifier = Modifier.glass(RoundedCornerShape(50), c, shadow = false).padding(horizontal = 12.dp, vertical = 4.dp))
    }
}

/** Текст и подвал (время, галочки) как .message-footer: подвал встаёт справа от последней строки, если помещается. */
@Composable
private fun TextWithFooter(text: @Composable (onLayout: (androidx.compose.ui.text.TextLayoutResult) -> Unit) -> Unit, footer: @Composable () -> Unit) {
    var lastLine by remember { mutableStateOf<androidx.compose.ui.text.TextLayoutResult?>(null) }
    androidx.compose.ui.layout.Layout(content = { text { lastLine = it }; footer() }) { measurables, constraints ->
        val gap = 10.dp.roundToPx()
        val t = measurables[0].measure(constraints.copy(minWidth = 0))
        val f = measurables[1].measure(constraints.copy(minWidth = 0))
        val layout = lastLine
        val lastRight = layout?.let { it.getLineRight(it.lineCount - 1).toInt() } ?: t.width
        val lines = layout?.lineCount ?: 1
        val max = constraints.maxWidth
        val (w, h, inline) = when {
            lines == 1 && t.width + gap + f.width <= max -> Triple(t.width + gap + f.width, maxOf(t.height, f.height), true)
            lastRight + gap + f.width <= max -> Triple(maxOf(t.width, lastRight + gap + f.width), t.height, true)
            else -> Triple(maxOf(t.width, f.width), t.height + f.height, false)
        }
        layout(w, h) {
            t.place(0, 0)
            f.place(w - f.width, if (inline) h - f.height - 1.dp.roundToPx() else t.height)
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(m: Message, mine: Boolean, chat: Chat?, me: String, replied: Message?, first: Boolean, tail: Boolean, onLong: () -> Unit, onSwipeReply: () -> Unit, onRetry: () -> Unit, onOpenMedia: (Message) -> Unit = {}, highlight: Boolean = false, onTap: (() -> Unit)? = null, onComments: ((Message) -> Unit)? = null) {
    val c = LocalCipher.current
    val showAuthor = !mine && chat != null && chat.isGroup && first
    var drag by remember { mutableFloatStateOf(0f) }
    val shape = remember(mine, tail) { BubbleShape(20.dp, if (!tail) 0 else if (mine) 1 else -1) }
    val maxW = (LocalConfiguration.current.screenWidthDp * 0.82f).dp
    val meta = if (mine) c.metaOut else c.metaIn
    // Стикер показывается без пузыря, как на сайте.
    val jumbo = if (m.kind == "text" && !m.deleted && !m.locked && m.replyTo == null && m.forwarded == null && m.mediaId == null && m.localPath == null) remember(m.body) { jumboSize(m.body) } else 0
    val bare = m.kind == "sticker" && m.sticker != null && !m.deleted || jumbo > 0 || m.kind == "round" && !m.deleted && m.replyTo == null && m.forwarded == null

    Row(
        Modifier.fillMaxWidth().padding(horizontal = 18.dp)
            .pointerInput(m.id) {
                // Свайп влево — ответить.
                detectHorizontalDragGestures(onDragEnd = { if (drag < -120f) onSwipeReply(); drag = 0f }, onDragCancel = { drag = 0f }) { _, d -> drag = (drag + d).coerceIn(-180f, 0f) }
            }
            .offset { IntOffset(drag.roundToInt(), 0) },
        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start, verticalAlignment = Alignment.Bottom,
    ) {
        if (!mine && chat?.isGroup == true) {
            if (tail) Avatar(m.author?.name ?: "?", m.author?.avatar, 32.dp) else Spacer(Modifier.width(32.dp))
            Spacer(Modifier.width(8.dp))
        }
        Column(
            Modifier.widthIn(max = maxW)
                .then(if (bare) Modifier else Modifier.gooBlob(m.clientId ?: m.id, 20.dp))
                .then(if (bare) Modifier else Modifier.shadow(1.dp, shape, ambientColor = Color(0x40000000), spotColor = Color(0x40000000)))
                .then(if (bare) Modifier else if (mine) Modifier.background(Brush.linearGradient(listOf(c.outTop, c.outBottom)), shape).border(1.dp, c.outLine, shape)
                      else Modifier.background(c.glass, shape).border(1.dp, c.hairline, shape))
                .combinedClickable(interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, indication = null,
                    onClick = { if (onTap != null) onTap() else if (m.state == SendState.FAILED) onRetry() }, onLongClick = onLong)
                .then(if (highlight) Modifier.border(2.dp, c.accent, shape) else Modifier)
                .padding(start = 13.dp, end = 12.dp, top = 7.dp, bottom = 7.dp),
        ) {
            if (showAuthor) Text(m.author?.name ?: "", color = ToneColors[tone(m.author?.name)], fontWeight = FontWeight(650), fontSize = 13.5.sp, modifier = Modifier.padding(bottom = 2.dp))
            m.forwarded?.let { Text("Переслано от $it", color = c.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium) }
            if (replied != null) {
                val who = replied.author?.name ?: "Ответ"
                val tc = ToneColors[tone(who)]
                val rs = RoundedCornerShape(topStart = 6.dp, bottomStart = 6.dp, topEnd = 12.dp, bottomEnd = 12.dp)
                Row(Modifier.padding(top = 2.dp, bottom = 6.dp).height(androidx.compose.foundation.layout.IntrinsicSize.Min).clip(rs).background(tc.copy(alpha = .12f))) {
                    Box(Modifier.width(3.dp).fillMaxHeight().background(tc))
                    Column(Modifier.padding(start = 10.dp, end = 10.dp, top = 4.dp, bottom = 5.dp)) {
                        Text(who, color = tc, fontSize = 13.sp, fontWeight = FontWeight(650), maxLines = 1, lineHeight = 17.sp)
                        Text(replied.preview, color = c.text, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, lineHeight = 18.sp)
                    }
                }
            }
            if (!m.deleted && (m.mediaId != null || m.localPath != null)) when {
                m.sealedMedia && m.file == null && m.localPath == null -> Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Lock, null, tint = c.muted, modifier = Modifier.size(20.dp))
                    Column(Modifier.padding(start = 8.dp)) {
                        Text("Зашифрованное вложение", color = c.text, fontSize = 14.sp)
                        Text("Недоступно на этом устройстве", color = c.muted, fontSize = 12.sp)
                    }
                }
                m.kind == "photo" -> PhotoContent(m, maxW - 26.dp) { onOpenMedia(m) }
                m.kind == "round" -> RoundNote(m, onLong)
                m.kind == "video" -> VideoContent(m, maxW - 26.dp, round = false) { onOpenMedia(m) }
                m.kind == "voice" -> VoiceContent(m, mine)
                else -> FileContent(m, mine)
            }
            if (!m.deleted) when {
                m.poll != null -> PollCard(m, mine, minOf(maxW - 26.dp, 280.dp))
                m.kind == "location" -> LocationCard(m, mine, minOf(maxW - 26.dp, 260.dp))
                m.kind == "treat" -> TreatCard(m, mine)
                jumbo > 0 -> JumboEmoji(m.body.trim(), jumbo, fresh = System.currentTimeMillis() - m.created < 15_000)
                bare -> StickerContent(m)
            }
            if (m.ghost && !m.deleted) Text("👻 " + if (m.ghostUntil > 0) "исчезнет в " + time(m.ghostUntil) else "исчезнет через минуту после прочтения",
                color = if (mine) c.metaOut else c.metaIn, fontSize = 11.sp)
            val hasMedia = !m.deleted && (m.mediaId != null || m.localPath != null)
            val body = when {
                m.deleted -> "Сообщение удалено"
                m.poll != null || bare || m.kind == "treat" || (m.kind == "location" && !m.locked) -> ""
                m.kind == "text" || m.body.isNotBlank() -> m.body
                hasMedia -> ""
                else -> m.preview
            }
            TextWithFooter(
                text = { onLayout ->
                    val font = LocalMessageFont.current
                    if (m.deleted || m.locked || m.kind != "text" && body == m.preview) Text(body, color = if (m.deleted || m.locked) c.muted else if (mine) c.outText else c.text, fontSize = font.sp, lineHeight = (font * 1.4f).sp,
                        fontStyle = if (m.deleted) androidx.compose.ui.text.font.FontStyle.Italic else null, onTextLayout = onLayout)
                    else RichText(body, if (mine) c.outText else c.text, font, onTextLayout = onLayout)
                },
                footer = {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                        if (m.pinned) Icon(Icons.Outlined.PushPin, "Закреплено", tint = meta, modifier = Modifier.size(11.dp))
                        if (m.encrypted) Icon(Icons.Outlined.Lock, "Зашифровано", tint = meta, modifier = Modifier.size(11.dp))
                        if (m.edited > 0) Text("изм.", color = meta, fontSize = 11.5.sp)
                        Text(time(m.created), color = meta, fontSize = 11.5.sp, lineHeight = 12.sp)
                        if (mine) when (m.state) {
                            SendState.PENDING -> Icon(Icons.Default.Schedule, "Отправляется", tint = meta, modifier = Modifier.size(13.dp))
                            SendState.FAILED -> Icon(Icons.Default.ErrorOutline, "Не отправлено — нажмите, чтобы повторить", tint = c.danger, modifier = Modifier.size(14.dp))
                            SendState.SENT -> {
                                val read = chat?.members?.any { it.user.id != me && it.readAt >= m.created } == true
                                Icon(if (read) Icons.Default.DoneAll else Icons.Default.Check, if (read) "Прочитано" else "Отправлено", tint = c.tick, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                },
            )
            if (!m.deleted && !m.locked && !hasMedia) firstUrl(body)?.let { LinkPreviewCard(it, mine, minOf(maxW - 26.dp, 300.dp)) }
            m.raw?.optString("transcript")?.ifBlank { null }?.takeUnless { it == "null" }?.let { Text("📝 $it", color = if (mine) c.outText else c.text, fontSize = 14.sp, modifier = Modifier.padding(top = 4.dp)) }
            if (!m.deleted) BotButtons(m)
            if (onComments != null && chat?.isChannel == true && m.state == SendState.SENT && !m.deleted) {
                val n = m.raw?.optInt("comments") ?: 0
                Row(Modifier.padding(top = 6.dp).fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { onComments(m) }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("💬", fontSize = 14.sp)
                    Text(if (n == 0) "Прокомментировать" else commentsLabel(n), color = c.accent, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 6.dp))
                }
            }
            if (m.reactions.isNotEmpty()) Row(Modifier.padding(top = 5.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                m.reactions.forEach { (e, n) ->
                    val my = m.myReaction == e
                    Text("$e $n", fontSize = 13.sp, color = if (my) c.accent else c.text, fontWeight = FontWeight.SemiBold, modifier = Modifier.clip(RoundedCornerShape(50))
                        .background(if (my) c.accent.copy(alpha = .22f) else c.text.copy(alpha = .08f))
                        .border(1.dp, if (my) c.accent.copy(alpha = .5f) else Color.Transparent, RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 2.dp))
                }
            }
        }
    }
}

@Composable
private fun AttachItem(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    val c = LocalCipher.current
    Column(Modifier.clip(RoundedCornerShape(16.dp)).clickable(interactionSource = null, indication = null, onClick = onClick).padding(horizontal = 6.dp, vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(46.dp).liquidPress().clip(CircleShape).background(c.accent.copy(alpha = .16f)), contentAlignment = Alignment.Center) { Icon(icon, null, tint = c.accent, modifier = Modifier.size(24.dp)) }
        Text(label, color = c.text, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
    }
}

/** Перед отправкой: миниатюры выбранного и подпись (как окно отправки файлов на сайте). */
@Composable
private fun AttachPreview(items: List<Pair<android.net.Uri, Boolean>>, initialCaption: String, onDismiss: () -> Unit, onSend: (List<Pair<android.net.Uri, Boolean>>, String) -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    var caption by remember { mutableStateOf(initialCaption) }
    AlertDialog(onDismissRequest = onDismiss, containerColor = MenuBg,
        title = { Text(if (items.size == 1) (if (items[0].second) "Отправить медиа" else "Отправить файл") else "Отправить ${items.size} шт.", color = c.text) },
        text = {
            Column {
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(items.size) { i ->
                        val (uri, visual) = items[i]
                        val type = context.contentResolver.getType(uri) ?: ""
                        if (visual && !type.startsWith("video/")) AsyncImage(uri, null, contentScale = ContentScale.Crop, modifier = Modifier.size(if (items.size == 1) 220.dp else 96.dp).clip(RoundedCornerShape(12.dp)))
                        else Box(Modifier.size(96.dp).clip(RoundedCornerShape(12.dp)).background(c.text.copy(alpha = .06f)), contentAlignment = Alignment.Center) {
                            Icon(if (type.startsWith("video/")) Icons.Default.PlayArrow else Icons.Outlined.AttachFile, null, tint = c.accent, modifier = Modifier.size(32.dp))
                        }
                    }
                }
                Box(Modifier.padding(top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .06f)).padding(12.dp)) {
                    if (caption.isEmpty()) Text("Подпись", color = c.muted, fontSize = 15.sp)
                    BasicTextField(caption, { caption = it }, textStyle = TextStyle(color = c.text, fontSize = 15.sp), cursorBrush = SolidColor(c.accent), maxLines = 4, modifier = Modifier.fillMaxWidth())
                }
            }
        },
        confirmButton = { TextButton({ onSend(items, caption.trim()) }) { Text("Отправить", color = c.accent, fontWeight = FontWeight.SemiBold) } },
        dismissButton = { TextButton(onDismiss) { Text("Отмена", color = c.muted) } })
}

/** «Кто прочитал» — readersDialog с сайта. */
@Composable
private fun ReadersDialog(m: Message, onClose: () -> Unit) {
    val c = LocalCipher.current
    var data by remember { mutableStateOf<io.cipherion.app.data.Repository.Readers?>(null) }
    var failed by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(m.id) { runCatching { CipherionApp.repo.readers(m) }.onSuccess { data = it }.onFailure { failed = humanError(it) } }
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, confirmButton = { TextButton(onClose) { Text("Закрыть", color = c.accent) } },
        title = { Text("Кто прочитал", color = c.text) },
        text = {
            val d = data
            when {
                failed != null -> Text(failed ?: "", color = c.muted)
                d == null -> androidx.compose.material3.CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
                else -> Column(Modifier.verticalScroll(androidx.compose.foundation.rememberScrollState())) {
                    if (d.read.isEmpty()) Text("Пока никто не прочитал", color = c.muted)
                    d.read.forEach { r ->
                        Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Avatar(r.name, r.avatar, 36.dp)
                            Column(Modifier.padding(start = 10.dp)) {
                                Text(r.name, color = c.text, fontSize = 15.sp)
                                if (r.at > 0) Text(listTime(r.at), color = c.muted, fontSize = 12.sp)
                            }
                        }
                    }
                    if (d.unread > 0) Text("Ещё не прочитали: ${d.unread}", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                    if (d.hidden > 0) Text("Скрыли отметки о прочтении: ${d.hidden}", color = c.muted, fontSize = 13.sp)
                }
            }
        })
}

/** Режим кнопки у поля ввода (голосовое или кружок) — общий для всех чатов, как в Telegram. */
private val RoundModeState = androidx.compose.runtime.mutableStateOf(false)
