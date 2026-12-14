package io.cipherion.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Cameraswitch
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.VolumeOff
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import io.cipherion.app.data.Message
import kotlinx.coroutines.delay
import java.io.File

// Видео-кружки как на сайте (round-video.js, tg-update.css): в ленте кружок крутится без звука,
// касание — увеличивается и играет со звуком, вокруг кольцо прогресса; повторное касание — пауза.

/** Какой кружок сейчас играет со звуком (только один на всё приложение). */
private object ActiveRound { var key by mutableStateOf<String?>(null) }

private fun clock(ms: Int) = (ms / 1000).let { "%d:%02d".format(it / 60, it % 60) }

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun RoundNote(m: Message, onLong: () -> Unit) {
    val c = LocalCipher.current
    val key = m.clientId ?: m.id
    val active = ActiveRound.key == key
    // Трафик: кружок скачивается по касанию; уже скачанные крутятся в ленте сами.
    val (file, failed) = rememberLocalFile(m, enabled = active)
    val frame = rememberVideoFrame(m)
    val screen = LocalConfiguration.current.screenWidthDp
    val size by animateDpAsState(if (active) minOf(340, screen - 72).dp else 200.dp, tween(260), label = "round")
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    var ready by remember { mutableStateOf(false) }
    var paused by remember { mutableStateOf(false) }
    var duration by remember { mutableIntStateOf(0) }
    var position by remember { mutableIntStateOf(0) }
    val autoplay = motionOn()

    DisposableEffect(key) { onDispose { player?.release(); player = null; if (ActiveRound.key == key) ActiveRound.key = null } }
    // Звук и повтор зависят от того, «открыт» ли кружок.
    LaunchedEffect(active, ready) {
        val p = player ?: return@LaunchedEffect
        if (!ready) return@LaunchedEffect
        if (active) { p.isLooping = false; p.setVolume(1f, 1f); p.seekTo(0); p.start(); paused = false }
        else { p.isLooping = true; p.setVolume(0f, 0f); if (autoplay) { if (!p.isPlaying) p.start() } else if (p.isPlaying) p.pause() }
    }
    LaunchedEffect(active) { while (active) { player?.let { runCatching { position = it.currentPosition } }; delay(100) } }

    Box(Modifier.padding(bottom = 5.dp).size(size + 12.dp), contentAlignment = Alignment.Center) {
        if (active) Canvas(Modifier.fillMaxSize()) {
            val w = 2.4f * this.size.minDimension / 100f
            drawCircle(Color.White.copy(alpha = .18f), this.size.minDimension / 2 - w, style = Stroke(w))
            val sweep = if (duration > 0) 360f * position / duration else 0f
            drawArc(c.accent, -90f, sweep, false, Offset(w, w), Size(this.size.width - 2 * w, this.size.height - 2 * w), style = Stroke(w, cap = StrokeCap.Round))
        }
        Box(Modifier.size(size).clip(CircleShape)
            .background(Brush.radialGradient(listOf(lerp(Color(0xFF2A3A33), c.accent, .3f), Color(0xFF141C18))))
            .combinedClickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onLongClick = onLong, onClick = {
                val p = player
                when {
                    !active -> ActiveRound.key = key
                    p == null -> Unit
                    p.isPlaying -> { p.pause(); paused = true }
                    else -> { p.start(); paused = false }
                }
            }), contentAlignment = Alignment.Center) {
            frame?.let { Image(it.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
            if (file != null) AndroidView({ ctx ->
                TextureView(ctx).apply {
                    surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                        override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
                            val mp = MediaPlayer()
                            runCatching {
                                mp.setDataSource(file.path); mp.setSurface(Surface(st)); mp.isLooping = true; mp.setVolume(0f, 0f)
                                mp.setOnPreparedListener { duration = it.duration; ready = true; if (autoplay || ActiveRound.key == key) it.start()
                                    // Кадр видео шире круга: обрезаем по центру, как object-fit: cover.
                                    val vw = it.videoWidth.toFloat(); val vh = it.videoHeight.toFloat()
                                    if (vw > 0 && vh > 0) { val s = maxOf(vw, vh) / minOf(vw, vh); scaleX = if (vw > vh) s else 1f; scaleY = if (vh > vw) s else 1f }
                                }
                                mp.setOnCompletionListener { if (ActiveRound.key == key) ActiveRound.key = null }
                                mp.prepareAsync()
                                player = mp
                            }.onFailure { mp.release() }
                        }
                        override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) {}
                        override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean { player?.release(); player = null; ready = false; return true }
                        override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}
                    }
                }
            }, Modifier.fillMaxSize())
            if (file == null && !failed) {
                if (active) androidx.compose.material3.CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(34.dp))
                else Box(Modifier.size(52.dp).clip(CircleShape).background(Color(0x99000000)), contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.PlayArrow, "Воспроизвести", tint = Color.White, modifier = Modifier.size(32.dp))
                }
            }
            if (failed && file == null) Text("Видео недоступно", color = Color.White.copy(alpha = .72f), fontSize = 13.sp)
            if (active && paused) Box(Modifier.size(56.dp).clip(CircleShape).background(Color(0x99000000)), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.PlayArrow, "Продолжить", tint = Color.White, modifier = Modifier.size(34.dp))
            }
            if (!active) {
                if (duration > 0) Text(clock(duration), color = Color.White, fontSize = 12.sp,
                    modifier = Modifier.align(Alignment.BottomStart).padding(start = 22.dp, bottom = 14.dp).clip(RoundedCornerShape(10.dp)).background(Color(0x99000000)).padding(horizontal = 8.dp, vertical = 1.dp))
                Box(Modifier.align(Alignment.BottomEnd).padding(end = 22.dp, bottom = 14.dp).size(24.dp).clip(CircleShape).background(Color(0x99000000)), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.VolumeOff, "Без звука", tint = Color.White, modifier = Modifier.size(14.dp))
                }
            } else if (duration > 0) Text(clock(maxOf(0, duration - position)), color = Color.White, fontSize = 12.sp,
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp).clip(RoundedCornerShape(10.dp)).background(Color(0x99000000)).padding(horizontal = 8.dp, vertical = 1.dp))
        }
    }
}

/**
 * Запись кружка (round-recorder): круглый предпросмотр с фронтальной камеры, кольцо до 60 секунд,
 * смена камеры, «Отмена» и «Отправить». Готовый файл отдаётся в [onDone].
 */
@SuppressLint("MissingPermission")
@Composable
fun RoundRecorder(target: File, held: Boolean = false, command: String? = null, cancelling: Boolean = false, onClose: () -> Unit, onDone: (File) -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    val c = LocalCipher.current
    fun granted(p: String) = ContextCompat.checkSelfPermission(context, p) == PackageManager.PERMISSION_GRANTED
    var allowed by remember { mutableStateOf(granted(Manifest.permission.CAMERA) && granted(Manifest.permission.RECORD_AUDIO)) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        allowed = r.values.all { it } || (granted(Manifest.permission.CAMERA) && granted(Manifest.permission.RECORD_AUDIO))
        if (!allowed) { toastText(context, "Нужен доступ к камере и микрофону"); onClose() }
    }
    LaunchedEffect(Unit) { if (!allowed) ask.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)) }
    var front by remember { mutableStateOf(true) }
    var capture by remember { mutableStateOf<VideoCapture<Recorder>?>(null) }
    var recording by remember { mutableStateOf<Recording?>(null) }
    var started by remember { mutableLongStateOf(0L) }
    var elapsed by remember { mutableFloatStateOf(0f) }
    var finishing by remember { mutableStateOf(false) }
    val limit = 60_000f
    val preview = remember { PreviewView(context).apply { implementationMode = PreviewView.ImplementationMode.COMPATIBLE; scaleType = PreviewView.ScaleType.FILL_CENTER } }

    fun stop(send: Boolean) { finishing = send; recording?.stop(); recording = null; if (!send) onClose() }
    BackHandler { stop(false) }
    // Запись удержанием кнопки в чате: отпустили — отправить, увели влево — отменить.
    LaunchedEffect(command) {
        when (command) {
            "send" -> if (recording != null && elapsed > 700) stop(true) else { if (allowed) toastText(context, "Слишком короткий кружок"); stop(false) }
            "cancel" -> stop(false)
        }
    }

    DisposableEffect(allowed, front) {
        if (!allowed) return@DisposableEffect onDispose {}
        val future = ProcessCameraProvider.getInstance(context)
        future.addListener({
            val provider = future.get()
            val p = Preview.Builder().build().also { it.surfaceProvider = preview.surfaceProvider }
            val rec = Recorder.Builder().setQualitySelector(QualitySelector.from(Quality.SD)).build()
            val vc = VideoCapture.withOutput(rec)
            runCatching {
                provider.unbindAll()
                provider.bindToLifecycle(lifecycle, if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA, p, vc)
                capture = vc
            }.onFailure { toastText(context, "Камера недоступна"); onClose() }
        }, ContextCompat.getMainExecutor(context))
        onDispose { runCatching { future.get().unbindAll() } }
    }
    // Запись начинается сама, как только камера готова; смена камеры во время записи начинает её заново.
    LaunchedEffect(capture) {
        val vc = capture ?: return@LaunchedEffect
        target.delete()
        recording = vc.output.prepareRecording(context, FileOutputOptions.Builder(target).build()).withAudioEnabled()
            .start(ContextCompat.getMainExecutor(context)) { e ->
                if (e is VideoRecordEvent.Finalize) {
                    if (finishing && !e.hasError() && target.length() > 0) onDone(target)
                    else if (finishing) { toastText(context, "Не удалось записать кружок"); onClose() }
                }
            }
        started = System.currentTimeMillis()
    }
    LaunchedEffect(started) {
        if (started == 0L) return@LaunchedEffect
        while (recording != null) { elapsed = (System.currentTimeMillis() - started).toFloat(); if (elapsed >= limit) { stop(true); break }; delay(100) }
    }

    Dialog(onDismissRequest = { stop(false) }, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Box(Modifier.fillMaxSize().background(Color(0xF2000000)), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(22.dp)) {
                Box(Modifier.fillMaxWidth(.86f).widthIn(max = 520.dp).aspectRatio(1f), contentAlignment = Alignment.Center) {
                    AndroidView({ preview }, Modifier.padding(9.dp).fillMaxSize().clip(CircleShape).graphicsLayer { })
                    Canvas(Modifier.fillMaxSize()) {
                        val w = 3.dp.toPx()
                        drawCircle(Color.White.copy(alpha = .18f), this.size.minDimension / 2 - w, style = Stroke(w * .6f))
                        drawArc(c.accent, -90f, 360f * (elapsed / limit).coerceIn(0f, 1f), false, Offset(w, w), Size(this.size.width - 2 * w, this.size.height - 2 * w), style = Stroke(w, cap = StrokeCap.Round))
                    }
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(clock(elapsed.toInt()), color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                    Text("Видеосообщение до 1 минуты", color = Color.White.copy(alpha = .7f), fontSize = 13.sp)
                }
                if (held) Text(if (cancelling) "Отпустите — кружок удалится" else "Отпустите, чтобы отправить · ‹ влево — отмена",
                    color = if (cancelling) Color(0xFFFF6B6B) else Color.White.copy(alpha = .85f), fontSize = 14.sp)
                else Row(horizontalArrangement = Arrangement.spacedBy(28.dp), verticalAlignment = Alignment.CenterVertically) {
                    RecorderButton(Icons.Outlined.Close, "Отмена", Color.White.copy(alpha = .16f)) { stop(false) }
                    RecorderButton(Icons.AutoMirrored.Filled.Send, "Отправить", c.accent, big = true) { if (elapsed > 700) stop(true) }
                    RecorderButton(Icons.Outlined.Cameraswitch, "Камера", Color.White.copy(alpha = .16f)) { recording?.stop(); recording = null; finishing = false; started = 0L; elapsed = 0f; capture = null; front = !front }
                }
            }
        }
    }
}

@Composable
private fun RecorderButton(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, bg: Color, big: Boolean = false, onClick: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(if (big) 72.dp else 56.dp).clip(CircleShape).background(bg).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
            Icon(icon, label, tint = Color.White, modifier = Modifier.size(if (big) 32.dp else 26.dp))
        }
        Text(label, color = Color.White.copy(alpha = .8f), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
    }
}

