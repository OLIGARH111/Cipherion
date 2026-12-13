package io.cipherion.app.ui

import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.ui.input.pointer.isCtrlPressed
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.graphics.Brush
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.focusable
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.InsertDriveFile
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Message
import io.cipherion.app.data.SendState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.ConcurrentHashMap

private const val LEVELS = "abcdefghijklmnopqrstuv"

/** Локальный файл вложения (скачивается и расшифровывается при первом показе). */
@Composable
internal fun rememberLocalFile(m: Message, enabled: Boolean = true): Pair<File?, Boolean> {
    var file by remember(m.mediaId, m.localPath) { mutableStateOf(CipherionApp.repo.media.cached(m)) }
    var failed by remember(m.mediaId) { mutableStateOf(false) }
    LaunchedEffect(m.mediaId, m.localPath, enabled) {
        if (file == null && enabled && (m.mediaId != null || m.localPath != null)) runCatching { CipherionApp.repo.media.local(m) }.onSuccess { file = it }.onFailure { failed = true }
    }
    return file to failed
}

fun mb(size: Long) = "%.2f МБ".format(size / 1024.0 / 1024.0)

/** Фото в пузыре (.media img): превью с сервера, у зашифрованного — расшифрованный файл. */
@Composable
fun PhotoContent(m: Message, maxW: Dp, onOpen: () -> Unit) {
    val c = LocalCipher.current
    val shape = RoundedCornerShape(16.dp)
    val mod = Modifier.padding(bottom = 5.dp).widthIn(min = 160.dp, max = maxW).heightIn(min = 120.dp, max = 420.dp).clip(shape).clickable(onClick = onOpen)
    when {
        m.localPath != null -> AsyncImage(File(m.localPath), "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = mod)
        m.sealedMedia -> {
            val (file, failed) = rememberLocalFile(m)
            if (file != null) AsyncImage(file, "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = mod)
            else Box(mod.size(220.dp, 180.dp).background(c.text.copy(alpha = .06f)), contentAlignment = Alignment.Center) {
                if (failed) Icon(Icons.Outlined.Lock, "Недоступно", tint = c.muted) else CircularProgressIndicator(Modifier.size(26.dp), color = c.accent, strokeWidth = 2.dp)
            }
        }
        m.mediaId != null -> AsyncImage(CipherionApp.repo.api.mediaUrl(m.mediaId), "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = mod)
    }
}

private val frames = ConcurrentHashMap<String, Bitmap>()

/** Первый кадр видео (обложка), у зашифрованного — из расшифрованного файла. */
@Composable
fun rememberVideoFrame(m: Message): Bitmap? {
    val key = m.mediaId ?: m.localPath ?: m.id
    var frame by remember(key) { mutableStateOf(frames[key]) }
    val (file, _) = rememberLocalFile(m, enabled = m.sealedMedia || m.localPath != null)
    LaunchedEffect(key, file) {
        if (frame != null) return@LaunchedEffect
        // Кадр из видео на компьютере не извлекается: показывается обложка с кнопкой воспроизведения.
        frame = null
    }
    return frame
}

/** Плитка сетки «Медиа» в профиле (.tgp-tile): фото или кадр видео, кружок — круглый. */
@Composable
fun MediaTile(m: Message, modifier: Modifier, onOpen: () -> Unit) {
    val c = LocalCipher.current
    val video = m.kind == "video" || m.kind == "round"
    Box(modifier.clip(RoundedCornerShape(16.dp)).background(c.text.copy(alpha = .06f)).clickable(onClick = onOpen), contentAlignment = Alignment.Center) {
        if (video) {
            rememberVideoFrame(m)?.let { androidx.compose.foundation.Image(it.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().then(if (m.kind == "round") Modifier.clip(CircleShape) else Modifier)) }
            Icon(Icons.Filled.PlayArrow, null, tint = Color.White, modifier = Modifier.align(Alignment.BottomEnd).padding(6.dp).size(20.dp))
        } else when {
            m.localPath != null -> AsyncImage(File(m.localPath), "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            m.sealedMedia -> {
                val (file, failed) = rememberLocalFile(m)
                if (file != null) AsyncImage(file, "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                else if (failed) Icon(Icons.Outlined.Lock, "Недоступно", tint = c.muted)
                else CircularProgressIndicator(Modifier.size(22.dp), color = c.accent, strokeWidth = 2.dp)
            }
            m.mediaId != null -> AsyncImage(CipherionApp.repo.api.mediaUrl(m.mediaId), "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

/** Кадр видео для обложки (как <video preload=metadata> с плашкой ▶). */
@Composable
fun VideoContent(m: Message, maxW: Dp, round: Boolean, onOpen: () -> Unit) {
    val c = LocalCipher.current
    val frame = rememberVideoFrame(m)
    val shape = if (round) CircleShape else RoundedCornerShape(16.dp)
    val size = if (round) Modifier.size(220.dp) else Modifier.widthIn(min = 200.dp, max = maxW).heightIn(min = 140.dp, max = 420.dp)
    Box(Modifier.padding(bottom = 5.dp).then(size).clip(shape).background(Color(0xFF0E1A17)).then(if (round) Modifier.border(3.dp, c.accent.copy(alpha = .5f), shape) else Modifier)
        .clickable(onClick = onOpen), contentAlignment = Alignment.Center) {
        frame?.let { androidx.compose.foundation.Image(it.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = if (round) Modifier.size(220.dp) else Modifier.widthIn(max = maxW).heightIn(max = 420.dp)) }
        Box(Modifier.size(52.dp).clip(CircleShape).background(Color(0x99000000)), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.PlayArrow, "Воспроизвести", tint = Color.White, modifier = Modifier.size(32.dp))
        }
    }
}

/** Файл (.file): значок, имя, размер, «зашифровано»; касание — скачать и открыть. */
@Composable
fun FileContent(m: Message, mine: Boolean) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    Row(Modifier.padding(vertical = 4.dp).widthIn(min = 200.dp).clip(RoundedCornerShape(12.dp)).clickable(enabled = !busy && m.state == SendState.SENT) {
        busy = true
        scope.launch {
            runCatching { CipherionApp.repo.media.local(m) }.onSuccess { openFile(context, it, m.shownType) }.onFailure { toastText(context, it.message ?: "Файл недоступен") }
            busy = false
        }
    }.padding(2.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(c.accent.copy(alpha = if (mine) .25f else .15f)), contentAlignment = Alignment.Center) {
            if (busy || m.state == SendState.PENDING) CircularProgressIndicator(Modifier.size(20.dp), color = c.accent, strokeWidth = 2.dp)
            else Icon(Icons.Outlined.InsertDriveFile, null, tint = c.accent, modifier = Modifier.size(22.dp))
        }
        Column(Modifier.padding(start = 10.dp, end = 8.dp).weight(1f, fill = false)) {
            Text(m.shownName, color = c.text, fontSize = 14.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(mb(m.shownSize), color = c.muted, fontSize = 12.sp)
                if (m.sealedMedia || (m.encrypted && m.localPath != null)) { Text(" · ", color = c.muted, fontSize = 12.sp); Icon(Icons.Outlined.Lock, null, tint = c.muted, modifier = Modifier.size(11.dp)); Text(" зашифровано", color = c.muted, fontSize = 12.sp) }
            }
        }
        Icon(Icons.Outlined.Download, "Скачать", tint = c.muted, modifier = Modifier.size(20.dp))
    }
}

/** Открыть файл программой Windows по умолчанию. Расширение нужно, чтобы Windows выбрала программу. */
fun openFile(context: Context, file: File, type: String) {
    runCatching { java.awt.Desktop.getDesktop().open(withExtension(file, type)) }.onFailure { toastText(context, "Нет программы, чтобы открыть этот файл") }
}

/** «Поделиться» на компьютере — сохранить копию файла в выбранную папку. */
fun shareFile(context: Context, file: File, type: String, name: String? = null) {
    val suggested = name ?: withExtension(file, type).name
    androidx.activity.result.contract.FileDialogs.save("Сохранить файл", suggested) { dst ->
        if (dst != null) runCatching { file.copyTo(dst, overwrite = true) }.onSuccess { toastText(context, "Файл сохранён") }.onFailure { toastText(context, "Не удалось сохранить файл") }
    }
}

private fun withExtension(file: File, type: String): File {
    if (file.name.contains('.')) return file
    val ext = when {
        type == "image/jpeg" -> "jpg"; type == "image/png" -> "png"; type == "image/gif" -> "gif"; type == "image/webp" -> "webp"
        type == "video/mp4" -> "mp4"; type == "video/webm" -> "webm"; type == "video/quicktime" -> "mov"
        type.startsWith("audio/ogg") -> "ogg"; type.startsWith("audio/webm") -> "webm"; type == "audio/mpeg" -> "mp3"; type.startsWith("audio/mp4") -> "m4a"; type == "audio/wav" -> "wav"
        type == "application/pdf" -> "pdf"; else -> "bin"
    }
    val copy = File(File(file.parentFile, "open").apply { mkdirs() }, file.name + "." + ext)
    if (!copy.exists() || copy.length() != file.length()) file.copyTo(copy, overwrite = true)
    return copy
}

fun toastText(context: Context, text: String?) = android.widget.Toast.makeText(context, text ?: "Ошибка", android.widget.Toast.LENGTH_SHORT).show()

// ---------- голосовые ----------

/** Один проигрыватель на всё приложение: новое голосовое останавливает предыдущее. Играет само приложение (FFmpeg). */
object VoicePlayer {
    var playing by mutableStateOf<String?>(null); private set
    var progress by mutableFloatStateOf(0f); private set
    var speed by mutableFloatStateOf(1f); private set
    private var player: io.cipherion.app.media.FfPlayer? = null
    private var current: String? = null
    fun toggle(id: String, file: File, @Suppress("UNUSED_PARAMETER") type: String = "audio/ogg") {
        val p = player
        if (current == id && p != null) {
            if (p.playing) { p.pause(); playing = null } else { p.play(); playing = id }
            return
        }
        p?.release()
        RoundPlayback.stopAll()
        player = io.cipherion.app.media.FfPlayer(file).also { it.speed = speed; it.play() }
        current = id; playing = id; progress = 0f
    }
    fun cycleSpeed() { speed = when (speed) { 1f -> 1.5f; 1.5f -> 2f; else -> 1f }; player?.speed = speed }
    fun seek(fraction: Float) { player?.seek(fraction); progress = fraction }
    fun tick() {
        val p = player ?: return
        progress = p.progress
        if (p.ended || p.failed) { playing = null; progress = 0f; current = null; p.release(); player = null }
    }
    fun stop() { player?.release(); player = null; current = null; playing = null; progress = 0f }
}

/** Голосовое (.voice-note): кнопка, волна из 48 полос, длительность, скорость 1×/1.5×/2×. */
@Composable
fun VoiceContent(m: Message, mine: Boolean) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var duration by remember(m.mediaId, m.localPath) { mutableStateOf(0L) }
    val id = m.clientId ?: m.id
    val playing = VoicePlayer.playing == id
    val (cached, _) = rememberLocalFile(m, enabled = false)
    LaunchedEffect(playing) { while (playing) { VoicePlayer.tick(); delay(80) } }
    LaunchedEffect(cached) { cached?.let { f -> duration = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { io.cipherion.app.media.FfPlayer.durationOf(f) } } }
    val bars = m.wave?.map { 3f + LEVELS.indexOf(it) * 1.1f } ?: List(48) { 4f }
    Row(Modifier.padding(vertical = 2.dp).width(250.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(42.dp).clip(CircleShape).background(c.accent).clickable(enabled = !busy) {
            busy = true
            scope.launch {
                runCatching { CipherionApp.repo.media.local(m) }.onSuccess { f ->
                    runCatching { VoicePlayer.toggle(id, f, m.shownType) }.onFailure { toastText(context, "Не удалось воспроизвести") }
                }.onFailure { toastText(context, it.message ?: "Файл недоступен") }
                busy = false
            }
        }, contentAlignment = Alignment.Center) {
            if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = c.onAccent, strokeWidth = 2.dp)
            else Icon(if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, if (playing) "Пауза" else "Воспроизвести", tint = c.onAccent, modifier = Modifier.size(26.dp))
        }
        Column(Modifier.padding(start = 10.dp).weight(1f)) {
            val p = if (playing) VoicePlayer.progress else 0f
            Canvas(Modifier.fillMaxWidth().height(26.dp).pointerInput(playing) { detectTapGestures { o -> if (playing) VoicePlayer.seek(o.x / size.width) } }) {
                val n = bars.size; val gap = 1.5.dp.toPx(); val w = (size.width - gap * (n - 1)) / n
                bars.forEachIndexed { i, h ->
                    val hh = (h.dp.toPx()).coerceAtMost(size.height)
                    drawRoundRect(if (i < (p * n).toInt()) c.accent else (if (mine) c.metaOut else c.muted).copy(alpha = .55f), Offset(i * (w + gap), (size.height - hh) / 2), Size(w, hh), CornerRadius(w / 2))
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                val shown = if (playing && duration > 0) (duration * VoicePlayer.progress).toLong() else duration
                Text(if (shown > 0) "%d:%02d".format(shown / 60000, shown / 1000 % 60) else "0:00", color = if (mine) c.metaOut else c.metaIn, fontSize = 11.5.sp)
                if (playing) Text("${VoicePlayer.speed.toString().removeSuffix(".0")}×", color = c.accent, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(start = 8.dp).clip(RoundedCornerShape(50)).background(c.accent.copy(alpha = .15f)).clickable { VoicePlayer.cycleSpeed() }.padding(horizontal = 6.dp))
            }
        }
    }
}

// ---------- полноэкранный просмотр ----------

/**
 * Просмотр фото и видео чата галереей: листание мышью/свайпом, стрелками на экране и клавишами ←/→,
 * лента миниатюр внизу, щипок/колесо с Ctrl и двойной щелчок — масштаб, Esc — закрыть.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun MediaViewer(m: Message, items: List<Message> = listOf(m), onClose: () -> Unit) {
    val context = LocalContext.current
    val c = LocalCipher.current
    BackHandler(onBack = onClose)
    val list = remember(items, m.id) { if (items.any { it.id == m.id }) items else listOf(m) }
    val pager = androidx.compose.foundation.pager.rememberPagerState(list.indexOfFirst { it.id == m.id }.coerceAtLeast(0)) { list.size }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val go = { d: Int -> val t = (pager.currentPage + d).coerceIn(0, list.lastIndex); if (t != pager.currentPage) scope.launch { pager.animateScrollToPage(t) } }
    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    val current = list[pager.currentPage.coerceIn(0, list.lastIndex)]
    var zoomed by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize().background(Color.Black)
        // Мышью: потянуть фото влево или вправо — следующее/предыдущее (пальцем листает сам пейджер).
        .pointerInput(list) {
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false, pass = androidx.compose.ui.input.pointer.PointerEventPass.Initial)
                if (down.type != androidx.compose.ui.input.pointer.PointerType.Mouse) return@awaitEachGesture
                var d = Offset.Zero
                while (true) {
                    val ev = awaitPointerEvent(androidx.compose.ui.input.pointer.PointerEventPass.Initial)
                    val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                    d = ch.position - down.position
                    if (!ch.pressed) break
                }
                if (!zoomed && kotlin.math.abs(d.x) > 80f && kotlin.math.abs(d.x) > kotlin.math.abs(d.y) * 1.5f) go(if (d.x < 0) 1 else -1)
            }
        }
        .focusRequester(focus).focusable().onPreviewKeyEvent { e ->
        if (e.type != androidx.compose.ui.input.key.KeyEventType.KeyDown) false
        else when (e.key) {
            androidx.compose.ui.input.key.Key.DirectionLeft -> { go(-1); true }
            androidx.compose.ui.input.key.Key.DirectionRight -> { go(1); true }
            androidx.compose.ui.input.key.Key.Escape -> { onClose(); true }
            else -> false
        }
    }) {
        androidx.compose.foundation.pager.HorizontalPager(pager, Modifier.fillMaxSize(), beyondViewportPageCount = 1, key = { list[it].id }) { page ->
            MediaPage(list[page], active = page == pager.currentPage) { if (page == pager.currentPage) zoomed = it }
        }
        // Стрелки по бокам, как в галерее на сайте.
        if (pager.currentPage > 0) GlassArrow(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "Предыдущее", Modifier.align(Alignment.CenterStart).padding(start = 16.dp)) { go(-1) }
        if (pager.currentPage < list.lastIndex) GlassArrow(Icons.AutoMirrored.Filled.KeyboardArrowRight, "Следующее", Modifier.align(Alignment.CenterEnd).padding(end = 16.dp)) { go(1) }
        Row(Modifier.statusBarsPadding().padding(10.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).padding(start = 8.dp)) {
                Text(current.author?.name ?: "", color = Color.White, fontWeight = FontWeight.SemiBold)
                Text((if (list.size > 1) "${pager.currentPage + 1} из ${list.size} · " else "") + java.text.SimpleDateFormat("d MMM, HH:mm", java.util.Locale("ru")).format(java.util.Date(current.created)),
                    color = Color.White.copy(alpha = .7f), fontSize = 13.sp)
            }
            val (file, _) = rememberLocalFile(current)
            if (file != null && !contentRestricted) ViewerButton(Icons.Outlined.Share, "Поделиться") { shareFile(context, file, current.shownType) }
            ViewerButton(Icons.Outlined.Close, "Закрыть", onClose)
        }
        // Лента миниатюр: видно, где ты в альбоме чата, и можно перепрыгнуть.
        if (list.size > 1) {
            val strip = androidx.compose.foundation.lazy.rememberLazyListState()
            LaunchedEffect(pager.currentPage) { strip.animateScrollToItem((pager.currentPage - 3).coerceAtLeast(0)) }
            androidx.compose.foundation.lazy.LazyRow(Modifier.align(Alignment.BottomCenter).padding(bottom = if (current.kind == "video") 74.dp else 14.dp)
                .widthIn(max = 640.dp).clip(RoundedCornerShape(18.dp)).background(Color(0x55000000)).padding(6.dp),
                state = strip, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                items(list.size) { i ->
                    val it = list[i]
                    val on = i == pager.currentPage
                    Box(Modifier.size(if (on) 52.dp else 44.dp).clip(RoundedCornerShape(10.dp))
                        .border(if (on) 2.dp else 0.dp, if (on) c.accent else Color.Transparent, RoundedCornerShape(10.dp))
                        .clickable { scope.launch { pager.animateScrollToPage(i) } }.background(Color(0xFF1A1F1E))) {
                        val thumb: Any? = if (it.kind == "photo") (it.localPath?.let(::File) ?: it.mediaId?.takeIf { !it.isEmpty() && !list[i].sealedMedia }?.let { id -> CipherionApp.repo.api.mediaUrl(id, preview = true) }) else null
                        if (thumb != null) AsyncImage(thumb, null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().alpha(if (on) 1f else .7f))
                        if (it.kind == "video") Icon(Icons.Filled.PlayArrow, null, tint = Color.White, modifier = Modifier.align(Alignment.Center).size(20.dp))
                    }
                }
            }
        }
    }
}

/** Одна страница галереи: фото с масштабом или видео (играет только открытая страница). */
@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
@Composable
private fun MediaPage(m: Message, active: Boolean, onZoom: (Boolean) -> Unit = {}) {
    val video = m.kind == "video" || m.kind == "round"
    val (file, failed) = rememberLocalFile(m)
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    if (!active && scale != 1f) { scale = 1f; offset = Offset.Zero }
    LaunchedEffect(scale > 1f) { onZoom(scale > 1f) }
    val state = rememberTransformableState { zoom, pan, _ -> scale = (scale * zoom).coerceIn(1f, 5f); offset = if (scale > 1f) offset + pan else Offset.Zero }
    Box(Modifier.fillMaxSize()) {
        when {
            video && file != null && active -> VideoPlayerView(file, Modifier.fillMaxSize())
            video -> Box(Modifier.align(Alignment.Center).size(72.dp).clip(CircleShape).background(Color(0x88000000)), contentAlignment = Alignment.Center) {
                if (failed) Text("!", color = Color.White) else if (file == null) CircularProgressIndicator(color = Color.White, modifier = Modifier.size(36.dp))
                else Icon(Icons.Filled.PlayArrow, null, tint = Color.White, modifier = Modifier.size(42.dp))
            }
            else -> {
                val model: Any? = file ?: m.mediaId?.takeIf { !m.sealedMedia }?.let { CipherionApp.repo.api.mediaUrl(it, preview = false) }
                AsyncImage(model, "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize().transformable(state, canPan = { scale > 1f })
                        .pointerInput(Unit) { detectTapGestures(onDoubleTap = { scale = if (scale > 1f) 1f else 2f; offset = Offset.Zero }) }
                        .onPointerEvent(androidx.compose.ui.input.pointer.PointerEventType.Scroll) { e ->
                            // Ctrl + колесо — масштаб, как в просмотрщиках на компьютере.
                            if (e.keyboardModifiers.isCtrlPressed) { val d = e.changes.first().scrollDelta.y; scale = (scale * (if (d < 0) 1.15f else 1 / 1.15f)).coerceIn(1f, 5f); if (scale == 1f) offset = Offset.Zero }
                        }
                        .graphicsLayer { scaleX = scale; scaleY = scale; translationX = offset.x; translationY = offset.y })
                if (file == null && m.sealedMedia && !failed) CircularProgressIndicator(color = Color.White, modifier = Modifier.align(Alignment.Center))
            }
        }
    }
}

@Composable
private fun GlassArrow(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, modifier: Modifier, onClick: () -> Unit) {
    Box(modifier.size(52.dp).liquidPress().clip(CircleShape).background(Color.White.copy(alpha = .14f)).border(1.dp, Color.White.copy(alpha = .24f), CircleShape)
        .clickable(interactionSource = null, indication = null, onClick = onClick), contentAlignment = Alignment.Center) {
        Icon(icon, label, tint = Color.White, modifier = Modifier.size(30.dp))
    }
}

@Composable
private fun ViewerButton(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Box(Modifier.size(44.dp).liquidPress().clip(CircleShape).background(Color.White.copy(alpha = .14f)).border(1.dp, Color.White.copy(alpha = .22f), CircleShape)
        .clickable(interactionSource = null, indication = null, onClick = onClick), contentAlignment = Alignment.Center) {
        Icon(icon, label, tint = Color.White)
    }
}

/** Открыт чат с защитой контента: просмотр медиа без «Поделиться». */
internal var contentRestricted by androidx.compose.runtime.mutableStateOf(false)

/**
 * Фото профиля на весь экран (на сайте аватар раскрывается на всю шапку): листание между аватаром и фото профиля,
 * щипок и двойное касание — масштаб, касание по фону — закрыть.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun PhotoViewer(ids: List<String>, start: Int = 0, title: String = "", onClose: () -> Unit) {
    if (ids.isEmpty()) return
    androidx.compose.ui.window.Dialog(onClose, androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false)) {
        val pager = androidx.compose.foundation.pager.rememberPagerState(start.coerceIn(0, ids.lastIndex)) { ids.size }
        val appear = remember { androidx.compose.animation.core.Animatable(if (io.cipherion.app.ui.motionOn()) 0f else 1f) }
        LaunchedEffect(Unit) { appear.animateTo(1f, androidx.compose.animation.core.tween(240, easing = androidx.compose.animation.core.FastOutSlowInEasing)) }
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = appear.value }.background(Color.Black)) {
            androidx.compose.foundation.pager.HorizontalPager(pager, Modifier.fillMaxSize()) { page ->
                var scale by remember { mutableFloatStateOf(1f) }
                var offset by remember { mutableStateOf(Offset.Zero) }
                val state = rememberTransformableState { zoom, pan, _ -> scale = (scale * zoom).coerceIn(1f, 5f); offset = if (scale > 1f) offset + pan else Offset.Zero }
                AsyncImage(CipherionApp.repo.api.mediaUrl(ids[page], preview = false), "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize().transformable(state, canPan = { scale > 1f })
                        .pointerInput(Unit) { detectTapGestures(onDoubleTap = { scale = if (scale > 1f) 1f else 2f; offset = Offset.Zero }, onTap = { if (scale <= 1f) onClose() }) }
                        .graphicsLayer { val s = scale * (.92f + .08f * appear.value); scaleX = s; scaleY = s; translationX = offset.x; translationY = offset.y })
            }
            Row(Modifier.statusBarsPadding().padding(10.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f).padding(start = 8.dp)) {
                    if (title.isNotBlank()) Text(title, color = Color.White, fontWeight = FontWeight.SemiBold)
                    if (ids.size > 1) Text("${pager.currentPage + 1} из ${ids.size}", color = Color.White.copy(alpha = .7f), fontSize = 13.sp)
                }
                Box(Modifier.size(44.dp).clip(CircleShape).background(Color(0x66000000)).clickable(onClick = onClose), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.Close, "Закрыть", tint = Color.White)
                }
            }
        }
    }
}


// ---------- видео: встроенный проигрыватель ----------

/** Кадр из [io.cipherion.app.media.FfPlayer], вписанный или обрезанный по размеру. */
@Composable
fun FfVideoFrame(p: io.cipherion.app.media.FfPlayer, modifier: Modifier, crop: Boolean = false) {
    Canvas(modifier) {
        @Suppress("UNUSED_VARIABLE") val n = p.frameNo
        val img = p.frame ?: return@Canvas
        val iw = img.width.toFloat(); val ih = img.height.toFloat()
        val k = if (crop) maxOf(size.width / iw, size.height / ih) else minOf(size.width / iw, size.height / ih)
        val w = iw * k; val h = ih * k
        drawImage(img, srcOffset = androidx.compose.ui.unit.IntOffset.Zero, srcSize = androidx.compose.ui.unit.IntSize(img.width, img.height),
            dstOffset = androidx.compose.ui.unit.IntOffset(((size.width - w) / 2).toInt(), ((size.height - h) / 2).toInt()),
            dstSize = androidx.compose.ui.unit.IntSize(w.toInt(), h.toInt()), filterQuality = androidx.compose.ui.graphics.FilterQuality.Medium)
    }
}

/** Видео во весь экран: пауза по щелчку или пробелу, полоса перемотки, время, звук. */
@Composable
fun VideoPlayerView(file: File, modifier: Modifier) {
    val c = LocalCipher.current
    val player = remember(file) { io.cipherion.app.media.FfPlayer(file, maxSide = 1920) }
    androidx.compose.runtime.DisposableEffect(player) { VoicePlayer.stop(); RoundPlayback.stopAll(); player.play(); onDispose { player.release() } }
    var tick by remember { mutableStateOf(0) }
    LaunchedEffect(player) { while (true) { delay(200); tick++ } }
    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    Box(modifier.focusRequester(focus).focusable().onPreviewKeyEvent { e ->
        if (e.type == androidx.compose.ui.input.key.KeyEventType.KeyDown && e.key == androidx.compose.ui.input.key.Key.Spacebar) { player.toggle(); true } else false
    }.clickable(interactionSource = null, indication = null) { player.toggle() }) {
        FfVideoFrame(player, Modifier.fillMaxSize())
        if (player.failed) Text("Не удалось воспроизвести видео", color = Color.White, modifier = Modifier.align(Alignment.Center))
        else if (!player.playing) Box(Modifier.align(Alignment.Center).size(72.dp).clip(CircleShape).background(Color(0x88000000)), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.PlayArrow, "Смотреть", tint = Color.White, modifier = Modifier.size(42.dp))
        }
        @Suppress("UNUSED_EXPRESSION") tick
        Row(Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xAA000000)))).padding(horizontal = 18.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(CircleShape).clickable { player.toggle() }, contentAlignment = Alignment.Center) {
                Icon(if (player.playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, null, tint = Color.White)
            }
            Text(clock(player.positionMs), color = Color.White, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 8.dp))
            LiquidSlider(player.progress, { player.seek(it) }, Modifier.weight(1f))
            Text(clock(player.durationMs), color = Color.White, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 8.dp))
            Box(Modifier.size(40.dp).clip(CircleShape).clickable { player.muted = !player.muted; player.seek(player.progress) }, contentAlignment = Alignment.Center) {
                Icon(if (player.muted) Icons.AutoMirrored.Filled.VolumeOff else Icons.AutoMirrored.Filled.VolumeUp, "Звук", tint = Color.White)
            }
        }
    }
}

private fun clock(ms: Long) = "%d:%02d".format(ms / 60000, ms / 1000 % 60)

/** Кружки: одновременно со звуком играет только один. */
object RoundPlayback {
    var active by mutableStateOf<String?>(null)
    fun stopAll() { active = null }
}
