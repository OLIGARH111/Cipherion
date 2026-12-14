package io.cipherion.app.ui

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.widget.VideoView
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
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import coil.compose.AsyncImage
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

/** Кадры-обложки хранятся на диске: каждое видео дёргается с сервера ради кадра один раз. */
private fun frameFile(key: String) = File(File(CipherionApp.instance.cacheDir, "frames").apply { mkdirs() },
    java.security.MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) }.take(32) + ".jpg")

/**
 * Первый кадр видео (обложка). Трафик: зашифрованное видео ради обложки не скачивается — кадр берётся,
 * только когда файл уже есть на телефоне; открытое читается с сервера частично (Range), один раз.
 */
@Composable
fun rememberVideoFrame(m: Message): Bitmap? {
    val key = m.mediaId ?: m.localPath ?: m.id
    var frame by remember(key) { mutableStateOf(frames[key]) }
    val (file, _) = rememberLocalFile(m, enabled = m.localPath != null)
    LaunchedEffect(key, file) {
        if (frame != null) return@LaunchedEffect
        frame = withContext(Dispatchers.IO) {
            val disk = frameFile(key)
            if (disk.exists()) BitmapFactory.decodeFile(disk.path)?.let { return@withContext it }
            runCatching {
                val r = MediaMetadataRetriever()
                try {
                    if (file != null) r.setDataSource(file.path)
                    else if (m.mediaId != null && !m.sealedMedia) { val url = CipherionApp.repo.api.mediaUrl(m.mediaId, preview = false); r.setDataSource(url, CipherionApp.repo.api.authHeaders(url)) }
                    else return@runCatching null
                    r.getFrameAtTime(100_000)?.let { b ->
                        // Обложке хватит 480 px — меньше памяти и места на диске.
                        val k = minOf(1f, 480f / maxOf(b.width, b.height))
                        if (k < 1f) Bitmap.createScaledBitmap(b, (b.width * k).toInt(), (b.height * k).toInt(), true) else b
                    }
                } finally { r.release() }
            }.getOrNull()?.also { b -> runCatching { disk.outputStream().use { b.compress(Bitmap.CompressFormat.JPEG, 80, it) } } }
        }?.also { frames[key] = it }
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
        if (!round && m.shownSize > 0) Text(mb(m.shownSize), color = Color.White, fontSize = 12.sp,
            modifier = Modifier.align(Alignment.BottomStart).padding(8.dp).clip(RoundedCornerShape(8.dp)).background(Color(0x99000000)).padding(horizontal = 6.dp, vertical = 2.dp))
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

fun openFile(context: Context, file: File, type: String) {
    val uri = FileProvider.getUriForFile(context, context.packageName + ".files", file)
    val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    runCatching { context.startActivity(Intent.createChooser(intent, "Открыть с помощью")) }.onFailure { toastText(context, "Нет приложения, чтобы открыть этот файл") }
}

fun shareFile(context: Context, file: File, type: String) {
    val uri = FileProvider.getUriForFile(context, context.packageName + ".files", file)
    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Поделиться"))
}

fun toastText(context: Context, text: String?) = android.widget.Toast.makeText(context, text ?: "Ошибка", android.widget.Toast.LENGTH_SHORT).show()

// ---------- голосовые ----------

/** Один проигрыватель на всё приложение: новое голосовое останавливает предыдущее. */
object VoicePlayer {
    var playing by mutableStateOf<String?>(null); private set
    var progress by mutableFloatStateOf(0f); private set
    var speed by mutableFloatStateOf(1f); private set
    private var player: MediaPlayer? = null

    fun toggle(id: String, file: File) {
        if (playing == id) { stop(); return }
        stop()
        player = MediaPlayer().apply {
            setDataSource(file.path); prepare()
            runCatching { playbackParams = playbackParams.setSpeed(speed) }
            setOnCompletionListener { stop() }
            start()
        }
        playing = id
    }

    fun cycleSpeed() {
        speed = when (speed) { 1f -> 1.5f; 1.5f -> 2f; else -> 1f }
        player?.let { p -> runCatching { p.playbackParams = p.playbackParams.setSpeed(speed) } }
    }

    fun seek(fraction: Float) { player?.let { it.seekTo((it.duration * fraction).toInt()); progress = fraction } }
    fun tick() { player?.let { if (it.duration > 0) progress = it.currentPosition.toFloat() / it.duration } }
    fun stop() { player?.runCatching { stop(); release() }; player = null; playing = null; progress = 0f }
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
    LaunchedEffect(cached) { cached?.let { f -> duration = withContext(Dispatchers.IO) { runCatching { MediaMetadataRetriever().run { try { setDataSource(f.path); extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLong() ?: 0 } finally { release() } } }.getOrDefault(0) } } }
    LaunchedEffect(playing) { while (playing) { VoicePlayer.tick(); delay(80) } }
    val bars = m.wave?.map { 3f + LEVELS.indexOf(it) * 1.1f } ?: List(48) { 4f }
    Row(Modifier.padding(vertical = 2.dp).width(250.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(42.dp).clip(CircleShape).background(c.accent).clickable(enabled = !busy) {
            busy = true
            scope.launch {
                runCatching { CipherionApp.repo.media.local(m) }.onSuccess { f ->
                    if (duration == 0L) duration = withContext(Dispatchers.IO) { runCatching { MediaMetadataRetriever().run { try { setDataSource(f.path); extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLong() ?: 0 } finally { release() } } }.getOrDefault(0) }
                    runCatching { VoicePlayer.toggle(id, f) }.onFailure { toastText(context, "Не удалось воспроизвести") }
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

/** Просмотр фото (щипок — масштаб, двойное касание — ×2) и видео; кнопки «поделиться» и «закрыть». */
@Composable
fun MediaViewer(m: Message, onClose: () -> Unit) {
    val context = LocalContext.current
    BackHandler(onBack = onClose)
    val video = m.kind == "video" || m.kind == "round"
    val (file, failed) = rememberLocalFile(m)
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    val state = rememberTransformableState { zoom, pan, _ -> scale = (scale * zoom).coerceIn(1f, 5f); offset = if (scale > 1f) offset + pan else Offset.Zero }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        when {
            video && file != null -> AndroidView({ ctx -> VideoView(ctx).apply {
                setMediaController(android.widget.MediaController(ctx).also { it.setAnchorView(this) })
                setVideoPath(file.path); setOnPreparedListener { start() }
            } }, Modifier.fillMaxSize().padding(top = 60.dp), onRelease = { it.stopPlayback() })
            !video -> {
                val model: Any? = file ?: m.mediaId?.takeIf { !m.sealedMedia }?.let { CipherionApp.repo.api.mediaUrl(it, preview = false) }
                AsyncImage(model, "Фото", imageLoader = CipherionApp.images, contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize().transformable(state).pointerInput(Unit) { detectTapGestures(onDoubleTap = { scale = if (scale > 1f) 1f else 2f; offset = Offset.Zero }) }
                        .graphicsLayer { scaleX = scale; scaleY = scale; translationX = offset.x; translationY = offset.y })
            }
        }
        if (file == null && video) Box(Modifier.align(Alignment.Center)) {
            if (failed) Text("Не удалось загрузить", color = Color.White) else CircularProgressIndicator(color = Color.White)
        }
        Row(Modifier.statusBarsPadding().padding(10.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(m.author?.name ?: "", color = Color.White, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f).padding(start = 8.dp))
            if (file != null && !contentRestricted) Box(Modifier.size(44.dp).clip(CircleShape).background(Color(0x66000000)).clickable { shareFile(context, file, m.shownType) }, contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Share, "Поделиться", tint = Color.White)
            }
            Box(Modifier.size(44.dp).clip(CircleShape).background(Color(0x66000000)).clickable(onClick = onClose), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Close, "Закрыть", tint = Color.White)
            }
        }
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
    androidx.compose.ui.window.Dialog(onClose, androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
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
