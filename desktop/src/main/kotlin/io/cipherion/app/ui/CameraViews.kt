package io.cipherion.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.outlined.Cameraswitch
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.FiberManualRecord
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import io.cipherion.app.media.RoundEncoder
import io.cipherion.app.media.Webcam
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

// Веб-камера на компьютере: снимок для отправки и запись кружка — как камера и RoundRecorder в Android-версии.

/** Предпросмотр веб-камеры: заполняет область, по умолчанию зеркально (как селфи на сайте). */
@Composable
internal fun WebcamView(cam: Webcam, modifier: Modifier, mirror: Boolean = true) {
    Canvas(modifier.background(Color.Black)) {
        @Suppress("UNUSED_VARIABLE") val n = cam.frameNo
        val img = cam.frame ?: return@Canvas
        val iw = img.width.toFloat(); val ih = img.height.toFloat()
        val k = maxOf(size.width / iw, size.height / ih)
        val w = iw * k; val h = ih * k
        scale(if (mirror) -1f else 1f, 1f) {
            drawImage(img, IntOffset.Zero, IntSize(img.width, img.height), IntOffset(((size.width - w) / 2).toInt(), ((size.height - h) / 2).toInt()),
                IntSize(w.toInt(), h.toInt()), filterQuality = FilterQuality.Medium)
        }
    }
}

@Composable
private fun rememberWebcam(index: Int): Webcam {
    val cam = remember(index) { Webcam(index) }
    DisposableEffect(cam) {
        Thread { cam.start() }.apply { isDaemon = true; start() }
        onDispose { cam.close() }
    }
    return cam
}

/** Снимок с веб-камеры: «Снять» сохраняет кадр JPEG и отдаёт его в отправку (с подписью, как выбранное фото). */
@Composable
fun CameraShot(target: File, onClose: () -> Unit, onShot: (File) -> Unit) {
    val context = LocalContext.current
    var index by remember { mutableIntStateOf(0) }
    val cam = rememberWebcam(index)
    LaunchedEffect(cam.failed) { cam.failed?.let { toastText(context, it); onClose() } }
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color(0xF2000000)), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(22.dp)) {
                Box(Modifier.fillMaxWidth(.8f).widthIn(max = 820.dp).aspectRatio(16f / 9f).clip(RoundedCornerShape(24.dp))) {
                    WebcamView(cam, Modifier.fillMaxSize())
                    if (!cam.ready) Text("Включаем камеру…", color = Color.White.copy(alpha = .7f), modifier = Modifier.align(Alignment.Center))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(28.dp), verticalAlignment = Alignment.CenterVertically) {
                    RecorderButton(Icons.Outlined.Close, "Отмена", Color.White.copy(alpha = .16f), onClick = onClose)
                    RecorderButton(Icons.Outlined.PhotoCamera, "Снять", LocalCipher.current.accent, big = true) {
                        cam.snapshot(target, mirror = true)?.let(onShot) ?: toastText(context, "Камера ещё не готова")
                    }
                    if (cam.count > 1) RecorderButton(Icons.Outlined.Cameraswitch, "Камера", Color.White.copy(alpha = .16f)) { index++ }
                }
            }
        }
    }
}

/** Кружок до минуты: запись начинается сама, когда камера дала первый кадр; круг прогресса — как на телефоне. */
@Composable
fun RoundRecorder(target: File, onClose: () -> Unit, onDone: (File) -> Unit) {
    val context = LocalContext.current
    val c = LocalCipher.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var index by remember { mutableIntStateOf(0) }
    val cam = rememberWebcam(index)
    var encoder by remember { mutableStateOf<RoundEncoder?>(null) }
    var elapsed by remember { mutableFloatStateOf(0f) }
    var busy by remember { mutableStateOf(false) }
    val limit = 60_000f
    LaunchedEffect(cam.failed) { cam.failed?.let { toastText(context, it); onClose() } }

    fun finish(send: Boolean) {
        val e = encoder ?: run { onClose(); return }
        if (busy) return
        busy = true; cam.onFrame = null; encoder = null
        scope.launch {
            val f = withContext(Dispatchers.IO) { e.finish(cancel = !send) }
            if (send && f != null) onDone(f) else { if (send) toastText(context, "Не удалось записать кружок"); onClose() }
        }
    }
    // Начать запись с первым кадром; смена камеры начинает её заново.
    LaunchedEffect(cam, cam.ready) {
        if (!cam.ready || encoder != null) return@LaunchedEffect
        val e = withContext(Dispatchers.IO) { runCatching { RoundEncoder(target).also { it.start() } }.getOrNull() }
        if (e == null) { toastText(context, "Не удалось начать запись"); onClose(); return@LaunchedEffect }
        encoder = e
        cam.onFrame = { b, w, h -> e.video(b, w, h) }
        while (encoder === e) { elapsed = e.elapsedMs.toFloat(); if (elapsed >= limit) { finish(true); break }; delay(100) }
    }
    DisposableEffect(Unit) { onDispose { encoder?.let { e -> cam.onFrame = null; Thread { e.finish(cancel = true) }.start() } } }

    Dialog({ finish(false) }, DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color(0xF2000000)), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(22.dp)) {
                Box(Modifier.fillMaxHeight(.6f).aspectRatio(1f), contentAlignment = Alignment.Center) {
                    WebcamView(cam, Modifier.padding(9.dp).fillMaxSize().clip(CircleShape))
                    Canvas(Modifier.fillMaxSize()) {
                        val w = 3.dp.toPx()
                        drawCircle(Color.White.copy(alpha = .18f), size.minDimension / 2 - w, style = Stroke(w * .6f))
                        drawArc(c.accent, -90f, 360f * (elapsed / limit).coerceIn(0f, 1f), false, Offset(w, w), Size(size.width - 2 * w, size.height - 2 * w), style = Stroke(w, cap = StrokeCap.Round))
                    }
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (encoder != null) Icon(Icons.Outlined.FiberManualRecord, null, tint = c.danger, modifier = Modifier.size(14.dp).padding(end = 2.dp))
                        Text("%d:%02d".format(elapsed.toInt() / 60000, elapsed.toInt() / 1000 % 60), color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 6.dp))
                    }
                    Text(if (!cam.ready) "Включаем камеру…" else "Видеосообщение до 1 минуты", color = Color.White.copy(alpha = .7f), fontSize = 13.sp)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(28.dp), verticalAlignment = Alignment.CenterVertically) {
                    RecorderButton(Icons.Outlined.Close, "Отмена", Color.White.copy(alpha = .16f)) { finish(false) }
                    RecorderButton(Icons.AutoMirrored.Filled.Send, "Отправить", c.accent, big = true) { if (elapsed > 700) finish(true) }
                    if (cam.count > 1) RecorderButton(Icons.Outlined.Cameraswitch, "Камера", Color.White.copy(alpha = .16f)) {
                        encoder?.let { e -> cam.onFrame = null; encoder = null; Thread { e.finish(cancel = true) }.start() }
                        elapsed = 0f; index++
                    }
                }
            }
        }
    }
}

@Composable
private fun RecorderButton(icon: ImageVector, label: String, bg: Color, big: Boolean = false, onClick: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(if (big) 72.dp else 56.dp).liquidPress(CircleShape, big = big, solid = big).clip(CircleShape).background(bg).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
            Icon(icon, label, tint = Color.White, modifier = Modifier.size(if (big) 32.dp else 26.dp))
        }
        Text(label, color = Color.White.copy(alpha = .8f), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
    }
}

/** Кружок во время удержания кнопки: круг камеры над перепиской, кольцо прогресса и подсказка. */
@Composable
fun RoundHoldOverlay(session: io.cipherion.app.media.RoundSession, cancel: Boolean, modifier: Modifier = Modifier) {
    val c = LocalCipher.current
    var elapsed by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(session) { while (true) { elapsed = session.elapsedMs.toFloat(); delay(80) } }
    val grow by androidx.compose.animation.core.animateFloatAsState(if (session.cam.ready) 1f else .6f,
        androidx.compose.animation.core.spring(.62f, 260f), label = "roundGrow")
    Box(modifier.fillMaxSize().background(Color(0x99000000)), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Box(Modifier.size(300.dp).androidxScale(grow), contentAlignment = Alignment.Center) {
                WebcamView(session.cam, Modifier.padding(8.dp).fillMaxSize().clip(CircleShape))
                if (!session.cam.ready) Text("Включаем камеру…", color = Color.White.copy(alpha = .75f), fontSize = 13.sp)
                Canvas(Modifier.fillMaxSize()) {
                    val w = 3.dp.toPx()
                    drawCircle(Color.White.copy(alpha = .18f), size.minDimension / 2 - w, style = Stroke(w * .6f))
                    drawArc(if (cancel) c.danger else c.accent, -90f, 360f * (elapsed / 60_000f).coerceIn(0f, 1f), false, Offset(w, w), Size(size.width - 2 * w, size.height - 2 * w), style = Stroke(w, cap = StrokeCap.Round))
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.glass(RoundedCornerShape(50), c, shadow = false).padding(horizontal = 14.dp, vertical = 7.dp)) {
                Icon(Icons.Outlined.FiberManualRecord, null, tint = c.danger, modifier = Modifier.size(12.dp))
                Text("%d:%02d".format(elapsed.toInt() / 60000, elapsed.toInt() / 1000 % 60), color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 6.dp, end = 10.dp))
                Text(if (cancel) "Отпустите — кружок удалится" else "Отпустите — отправить · ‹ влево — отмена", color = if (cancel) c.danger else c.muted, fontSize = 13.sp)
            }
        }
    }
}

private fun Modifier.androidxScale(k: Float) = this.then(Modifier.graphicsLayer { scaleX = k; scaleY = k; alpha = (k - .5f) * 2f })
