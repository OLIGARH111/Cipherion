package io.cipherion.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.outlined.Cameraswitch
import androidx.compose.material.icons.outlined.ScreenShare
import androidx.compose.material.icons.outlined.StopScreenShare
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.MicOff
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material.icons.outlined.VideocamOff
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asComposeImageBitmap
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.activity.compose.BackHandler
import dev.onvoid.webrtc.media.FourCC
import dev.onvoid.webrtc.media.video.VideoBufferConverter
import dev.onvoid.webrtc.media.video.VideoFrame
import dev.onvoid.webrtc.media.video.VideoTrack
import dev.onvoid.webrtc.media.video.VideoTrackSink
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Calls
import io.cipherion.app.data.Chat
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.ImageInfo
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import kotlin.math.PI
import kotlin.math.sin

// Звонки на компьютере — тот же экран, что в Android-версии (ui/CallScreen.kt), с видео через Skia.

/** На компьютере разрешения на микрофон и камеру даёт система при первом обращении. */
@Composable
fun rememberCallPermissions(): (video: Boolean, then: () -> Unit) -> Unit = { _, then -> then() }

/** Начать звонок из любого экрана: подтверждение не нужно — кнопку нажимают осознанно. */
@Composable
fun rememberStartCall(): (Chat, Boolean) -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val ask = rememberCallPermissions()
    return { chat, video -> ask(video) { scope.launch { runCatching { Calls.start(chat, video) }.onFailure { toastText(context, humanError(it)) } } } }
}

@Composable
fun rememberJoinRoom(): (Chat) -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val ask = rememberCallPermissions()
    return { chat -> ask(false) { scope.launch { runCatching { Calls.room(chat) }.onFailure { toastText(context, humanError(it)) } } } }
}

/** Слой звонка поверх приложения: полноэкранный экран или полоска «Вернуться к звонку». */
@Composable
fun CallOverlay() {
    val ui by Calls.ui.collectAsState()
    val call = ui ?: return
    var minimized by remember(call.id.ifEmpty { "new" }) { mutableStateOf(false) }
    if (minimized && call.phase != Calls.Phase.INCOMING) CallBar(call) { minimized = false }
    else CallScreen(call) { minimized = true }
}

@Composable
private fun CallBar(call: Calls.Ui, onOpen: () -> Unit) {
    val c = LocalCipher.current
    val elapsed = rememberElapsed(call.started)
    Row(Modifier.fillMaxWidth().background(c.accent).statusBarsPadding().clickable(onClick = onOpen).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Filled.Call, null, tint = c.onAccent, modifier = Modifier.size(16.dp))
        Text(call.title + " · " + (elapsed ?: call.status), color = c.onAccent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 8.dp).weight(1f), maxLines = 1)
        Text("Вернуться", color = c.onAccent, fontSize = 13.sp)
    }
}

@Composable
private fun rememberElapsed(started: Long): String? {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(started) { while (started > 0) { now = System.currentTimeMillis(); delay(1000) } }
    if (started <= 0) return null
    val s = ((now - started) / 1000).coerceAtLeast(0)
    return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
}

@Composable
private fun CallScreen(call: Calls.Ui, onMinimize: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val repo = CipherionApp.repo
    val chat = repo.chats.collectAsState().value.firstOrNull { it.id == call.chat }
    val me = repo.me?.id ?: ""
    val ask = rememberCallPermissions()
    fun nameOf(user: String) = chat?.members?.firstOrNull { it.user.id == user }?.user?.name ?: chat?.title ?: "Участник"
    fun avatarOf(user: String) = chat?.members?.firstOrNull { it.user.id == user }?.user?.avatar
    BackHandler { if (call.phase == Calls.Phase.INCOMING) Unit else onMinimize() }

    if (call.phase == Calls.Phase.INCOMING) Ringer()

    Box(Modifier.fillMaxSize().background(Color(0xFF07110F))) {
        val remotes = call.remotes.values.filter { it.user != me }
        val videos = remotes.filter { it.video != null && it.camera }
        if (call.phase != Calls.Phase.INCOMING && videos.isNotEmpty()) {
            if (videos.size == 1) VideoView(videos[0].video!!, mirror = false, Modifier.fillMaxSize())
            else LazyVerticalGrid(GridCells.Adaptive(360.dp), Modifier.fillMaxSize().statusBarsPadding().padding(top = 80.dp, bottom = 150.dp)) {
                items(videos, key = { it.user }) { r ->
                    Box(Modifier.aspectRatio(16f / 9f).padding(3.dp).clip(RoundedCornerShape(14.dp))) {
                        VideoView(r.video!!, mirror = false, Modifier.fillMaxSize())
                        Text(nameOf(r.user), color = Color.White, fontSize = 12.sp, modifier = Modifier.align(Alignment.BottomStart).padding(8.dp).background(Color(0x80000000), RoundedCornerShape(8.dp)).padding(horizontal = 6.dp, vertical = 2.dp))
                    }
                }
            }
        } else {
            // Без видео — лица участников, как .call-face на сайте.
            Column(Modifier.fillMaxSize().ambient(c).padding(bottom = 120.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                val faces = if (chat?.kind == "direct" || remotes.isEmpty()) listOf(chat?.peer(me)?.id ?: "") else remotes.map { it.user }
                if (faces.size <= 1) {
                    val user = faces.firstOrNull().orEmpty()
                    Box(Modifier.size(150.dp).clip(CircleShape).border(2.dp, c.accent.copy(alpha = .35f), CircleShape).padding(8.dp)) {
                        Avatar(if (user.isEmpty()) call.title else nameOf(user), if (user.isEmpty()) chat?.avatar else avatarOf(user), 134.dp)
                    }
                } else LazyVerticalGrid(GridCells.Adaptive(110.dp), Modifier.widthIn(max = 600.dp).fillMaxWidth().height(260.dp).padding(horizontal = 24.dp)) {
                    items(faces) { u ->
                        Column(Modifier.padding(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Avatar(nameOf(u), avatarOf(u), 64.dp)
                            Text(nameOf(u), color = c.text, fontSize = 12.sp, maxLines = 1, modifier = Modifier.padding(top = 4.dp))
                        }
                    }
                }
            }
        }

        // Шапка: свернуть, имя, состояние или время.
        Column(Modifier.fillMaxWidth().statusBarsPadding().padding(top = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                if (call.phase != Calls.Phase.INCOMING) Box(Modifier.size(44.dp).clip(CircleShape).background(Color(0x55000000)).clickable(onClick = onMinimize), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.ExpandMore, "Свернуть", tint = Color.White)
                } else Spacer(Modifier.size(44.dp))
                Spacer(Modifier.weight(1f))
            }
            Text(call.title, color = Color.White, fontSize = 24.sp, fontWeight = FontWeight(650), maxLines = 1, modifier = Modifier.padding(horizontal = 24.dp))
            val elapsed = rememberElapsed(if (call.phase == Calls.Phase.ACTIVE) call.started else 0)
            Text(when {
                call.phase == Calls.Phase.INCOMING -> if (call.video) "Входящий видеозвонок" else "Входящий аудиозвонок"
                call.room -> call.status + if (call.participants.size > 1) " · ${call.participants.size}" else ""
                elapsed != null && remotes.any { it.connected } -> elapsed
                else -> call.status
            }, color = Color(0xCCFFFFFF), fontSize = 15.sp, modifier = Modifier.padding(top = 4.dp))
        }

        // Своё видео в углу.
        val local = call.localVideo
        if (local != null && call.camera && call.phase != Calls.Phase.INCOMING)
            Box(Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(top = 96.dp, end = 14.dp).width(220.dp).height(124.dp).clip(RoundedCornerShape(16.dp)).border(1.dp, Color(0x55FFFFFF), RoundedCornerShape(16.dp))) {
                VideoView(local, mirror = true, Modifier.fillMaxSize(), overlay = true)
            }

        // Кнопки.
        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(bottom = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (call.phase == Calls.Phase.INCOMING) {
                Row(Modifier.widthIn(max = 420.dp).fillMaxWidth().padding(horizontal = 48.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    RoundButton(Icons.Filled.CallEnd, "Отклонить", Color(0xFFE5484D)) { scope.launch { Calls.reject() } }
                    RoundButton(if (call.video) Icons.Outlined.Videocam else Icons.Filled.Call, "Принять", Color(0xFF2FBF7A)) {
                        ask(call.video) { scope.launch { runCatching { Calls.accept() }.onFailure { toastText(context, humanError(it)) } } }
                    }
                }
            } else {
                Row(Modifier.widthIn(max = 520.dp).fillMaxWidth().padding(horizontal = 18.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                    if (!call.listener) {
                        SmallButton(if (call.mic) Icons.Outlined.Mic else Icons.Outlined.MicOff, if (call.mic) "Микрофон" else "Без звука", active = !call.mic) { Calls.toggleMic() }
                        if (!call.room) SmallButton(if (call.camera) Icons.Outlined.Videocam else Icons.Outlined.VideocamOff, "Камера", active = call.camera) { ask(true) { Calls.toggleCamera() } }
                        if (call.camera && !call.screen && call.cameras > 1) SmallButton(Icons.Outlined.Cameraswitch, "Повернуть", active = false) { Calls.switchCamera() }
                        if (!call.room) SmallButton(if (call.screen) Icons.Outlined.StopScreenShare else Icons.Outlined.ScreenShare, "Экран", active = call.screen) {
                            if (call.screen) Calls.stopScreenShare() else Calls.startScreenShare()
                        }
                    }
                }
                Spacer(Modifier.height(22.dp))
                RoundButton(Icons.Filled.CallEnd, if (call.room) "Выйти" else "Завершить", Color(0xFFE5484D)) { scope.launch { Calls.hangup() } }
            }
        }
    }
}

@Composable
private fun RoundButton(icon: ImageVector, label: String, color: Color, onClick: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(70.dp).liquidPress(CircleShape, big = true, solid = true).clip(CircleShape).background(color).clickable(onClick = onClick), contentAlignment = Alignment.Center) { Icon(icon, label, tint = Color.White, modifier = Modifier.size(32.dp)) }
        Text(label, color = Color.White, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp))
    }
}

@Composable
private fun SmallButton(icon: ImageVector, label: String, active: Boolean, onClick: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(56.dp).liquidPress(CircleShape).clip(CircleShape).background(if (active) Color.White else Color(0x33FFFFFF)).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
            Icon(icon, label, tint = if (active) Color(0xFF07110F) else Color.White, modifier = Modifier.size(26.dp))
        }
        Text(label, color = Color(0xCCFFFFFF), fontSize = 12.sp, modifier = Modifier.padding(top = 5.dp))
    }
}

/** Кадры WebRTC (I420) → BGRA → картинка Skia; два буфера, чтобы не рисовать кадр, который сейчас пишется. */
private class FrameSink : VideoTrackSink {
    var frameNo by mutableIntStateOf(0)
    @Volatile var frame: ImageBitmap? = null
    @Volatile var rotation = 0
    private val bitmaps = arrayOfNulls<Bitmap>(2)
    private var idx = 0
    private var bytes = ByteArray(0)
    private var last = 0L
    @Volatile var closed = false

    override fun onVideoFrame(f: VideoFrame) {
        if (closed) return
        val now = System.nanoTime()
        if (now - last < 30_000_000L) return // не больше ~33 кадров в секунду
        last = now
        val w = f.buffer.width; val h = f.buffer.height
        if (w <= 0 || h <= 0) return
        if (bytes.size != w * h * 4) bytes = ByteArray(w * h * 4)
        runCatching { VideoBufferConverter.convertFromI420(f.buffer, bytes, FourCC.ARGB) }.onFailure { return }
        val info = ImageInfo(w, h, ColorType.BGRA_8888, ColorAlphaType.OPAQUE)
        idx = 1 - idx
        val bmp = bitmaps[idx]?.takeIf { it.width == w && it.height == h } ?: Bitmap().also { it.allocPixels(info); bitmaps[idx]?.close(); bitmaps[idx] = it }
        bmp.installPixels(info, bytes, w * 4)
        rotation = f.rotation
        frame = bmp.asComposeImageBitmap()
        java.awt.EventQueue.invokeLater { frameNo++ }
    }

    fun close() { closed = true }
}

/** Видео WebRTC в Compose: заполняет область с обрезкой краёв, как object-fit: cover на сайте. */
@Composable
private fun VideoView(track: VideoTrack, mirror: Boolean, modifier: Modifier, @Suppress("UNUSED_PARAMETER") overlay: Boolean = false) {
    val sink = remember(track) { FrameSink() }
    DisposableEffect(track) {
        runCatching { track.addSink(sink) }
        onDispose { sink.close(); runCatching { track.removeSink(sink) } }
    }
    Canvas(modifier.background(Color.Black)) {
        @Suppress("UNUSED_VARIABLE") val n = sink.frameNo
        val img = sink.frame ?: return@Canvas
        // Кадры с телефона приходят с поворотом (обычно 90° или 270°): без него собеседник лежит на боку.
        val rot = ((sink.rotation % 360) + 360) % 360
        val side = rot == 90 || rot == 270
        val ew = (if (side) img.height else img.width).toFloat(); val eh = (if (side) img.width else img.height).toFloat()
        // Вертикальное видео с телефона в широком окне показываем целиком (по бокам тёмные поля), как в Telegram;
        // в остальных случаях — заполняем область.
        val k = if ((ew > eh) != (size.width > size.height)) minOf(size.width / ew, size.height / eh) else maxOf(size.width / ew, size.height / eh)
        val w = img.width * k; val h = img.height * k
        scale(if (mirror) -1f else 1f, 1f) {
            rotate(rot.toFloat()) {
                drawImage(img, IntOffset.Zero, IntSize(img.width, img.height),
                    IntOffset(((size.width - w) / 2).toInt(), ((size.height - h) / 2).toInt()), IntSize(w.toInt(), h.toInt()), filterQuality = FilterQuality.Medium)
            }
        }
    }
}

/** Мелодия входящего звонка (два тона, как на сайте), пока он не принят или не отклонён. */
@Composable
private fun Ringer() {
    DisposableEffect(Unit) {
        val stop = java.util.concurrent.atomic.AtomicBoolean(false)
        Thread({
            runCatching {
                val fmt = AudioFormat(44100f, 16, 1, true, false)
                val line = AudioSystem.getSourceDataLine(fmt); line.open(fmt); line.start()
                fun tone(freq: Double, ms: Int): ByteArray {
                    val n = 44100 * ms / 1000; val out = ByteArray(n * 2)
                    for (i in 0 until n) {
                        val env = minOf(1.0, i / 600.0, (n - i) / 600.0)
                        val v = (sin(2 * PI * freq * i / 44100) * 0.22 * env * Short.MAX_VALUE).toInt()
                        out[2 * i] = v.toByte(); out[2 * i + 1] = (v shr 8).toByte()
                    }
                    return out
                }
                val a = tone(660.0, 180); val b = tone(880.0, 260); val gap = ByteArray(44100 * 2 * 3 / 2)
                while (!stop.get()) { line.write(a, 0, a.size); line.write(b, 0, b.size); if (!stop.get()) line.write(gap, 0, gap.size) }
                line.flush(); line.close()
            }
        }, "ringer").apply { isDaemon = true; start() }
        onDispose { stop.set(true) }
    }
}
