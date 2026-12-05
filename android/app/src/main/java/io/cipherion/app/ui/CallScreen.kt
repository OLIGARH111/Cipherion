package io.cipherion.app.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.automirrored.outlined.VolumeUp
import androidx.compose.material.icons.automirrored.outlined.VolumeDown
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import io.cipherion.app.CipherionApp
import io.cipherion.app.Notifications
import io.cipherion.app.data.Calls
import io.cipherion.app.data.Chat
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoTrack

/** Разрешения для звонка: микрофон, а для видео ещё камера. Возвращает функцию «спросить и выполнить». */
@Composable
fun rememberCallPermissions(): (video: Boolean, then: () -> Unit) -> Unit {
    val context = LocalContext.current
    var pending by remember { mutableStateOf<(() -> Unit)?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        if (r[Manifest.permission.RECORD_AUDIO] != false && r.values.any { it }) pending?.invoke()
        else toastText(context, "Для звонка нужен доступ к микрофону")
        pending = null
    }
    return { video, then ->
        val need = listOfNotNull(Manifest.permission.RECORD_AUDIO, if (video) Manifest.permission.CAMERA else null)
            .filter { context.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (need.isEmpty()) then() else { pending = then; launcher.launch(need.toTypedArray()) }
    }
}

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
    val screenShare = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()) { r ->
        if (r.resultCode == android.app.Activity.RESULT_OK && r.data != null) Calls.startScreenShare(r.data!!)
    }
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
    LaunchedEffect(call.phase) { if (call.phase != Calls.Phase.INCOMING) Notifications.clearCall(context) }

    Box(Modifier.fillMaxSize().background(Color(0xFF07110F))) {
        val remotes = call.remotes.values.filter { it.user != me }
        val videos = remotes.filter { it.video != null && it.camera }
        if (call.phase != Calls.Phase.INCOMING && videos.isNotEmpty()) {
            if (videos.size == 1) VideoView(videos[0].video!!, mirror = false, Modifier.fillMaxSize())
            else LazyVerticalGrid(GridCells.Fixed(2), Modifier.fillMaxSize().statusBarsPadding().padding(top = 80.dp, bottom = 150.dp)) {
                items(videos, key = { it.user }) { r ->
                    Box(Modifier.aspectRatio(.75f).padding(3.dp).clip(RoundedCornerShape(14.dp))) {
                        VideoView(r.video!!, mirror = false, Modifier.fillMaxSize())
                        Text(nameOf(r.user), color = Color.White, fontSize = 12.sp, modifier = Modifier.align(Alignment.BottomStart).padding(8.dp).background(Color(0x80000000), RoundedCornerShape(8.dp)).padding(horizontal = 6.dp, vertical = 2.dp))
                    }
                }
            }
        } else {
            // Без видео — лица участников, как .call-face на сайте.
            Column(Modifier.fillMaxSize().ambient(c).statusBarsPadding().padding(top = 90.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                val faces = if (chat?.kind == "direct" || remotes.isEmpty()) listOf(chat?.peer(me)?.id ?: "") else remotes.map { it.user }
                if (faces.size <= 1) {
                    val user = faces.firstOrNull().orEmpty()
                    Box(Modifier.size(150.dp).clip(CircleShape).border(2.dp, c.accent.copy(alpha = .35f), CircleShape).padding(8.dp)) {
                        Avatar(if (user.isEmpty()) call.title else nameOf(user), if (user.isEmpty()) chat?.avatar else avatarOf(user), 134.dp)
                    }
                } else LazyVerticalGrid(GridCells.Fixed(3), Modifier.fillMaxWidth().height(260.dp).padding(horizontal = 24.dp)) {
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
            Box(Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(top = 96.dp, end = 14.dp).width(108.dp).height(160.dp).clip(RoundedCornerShape(16.dp)).border(1.dp, Color(0x55FFFFFF), RoundedCornerShape(16.dp))) {
                VideoView(local, mirror = true, Modifier.fillMaxSize(), overlay = true)
            }

        // Кнопки.
        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(bottom = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (call.phase == Calls.Phase.INCOMING) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 48.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    RoundButton(Icons.Filled.CallEnd, "Отклонить", Color(0xFFE5484D)) { scope.launch { Calls.reject() } }
                    RoundButton(if (call.video) Icons.Outlined.Videocam else Icons.Filled.Call, "Принять", Color(0xFF2FBF7A)) {
                        ask(call.video) { scope.launch { runCatching { Calls.accept() }.onFailure { toastText(context, humanError(it)) } } }
                    }
                }
            } else {
                Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                    if (!call.listener) {
                        SmallButton(if (call.mic) Icons.Outlined.Mic else Icons.Outlined.MicOff, if (call.mic) "Микрофон" else "Без звука", active = !call.mic) { Calls.toggleMic() }
                        if (!call.room) SmallButton(if (call.camera) Icons.Outlined.Videocam else Icons.Outlined.VideocamOff, "Камера", active = call.camera) { ask(true) { Calls.toggleCamera() } }
                        if (call.camera && !call.screen) SmallButton(Icons.Outlined.Cameraswitch, "Повернуть", active = false) { Calls.switchCamera() }
                        if (!call.room) SmallButton(if (call.screen) Icons.Outlined.StopScreenShare else Icons.Outlined.ScreenShare, "Экран", active = call.screen) {
                            if (call.screen) Calls.stopScreenShare()
                            else runCatching { screenShare.launch((context.getSystemService(android.content.Context.MEDIA_PROJECTION_SERVICE) as android.media.projection.MediaProjectionManager).createScreenCaptureIntent()) }
                                .onFailure { toastText(context, "Демонстрация экрана недоступна") }
                        }
                    }
                    SmallButton(if (call.speaker) Icons.AutoMirrored.Outlined.VolumeUp else Icons.AutoMirrored.Outlined.VolumeDown, "Динамик", active = call.speaker) { Calls.toggleSpeaker() }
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
        Box(Modifier.size(70.dp).clip(CircleShape).background(color).clickable(onClick = onClick), contentAlignment = Alignment.Center) { Icon(icon, label, tint = Color.White, modifier = Modifier.size(32.dp)) }
        Text(label, color = Color.White, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp))
    }
}

@Composable
private fun SmallButton(icon: ImageVector, label: String, active: Boolean, onClick: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(56.dp).clip(CircleShape).background(if (active) Color.White else Color(0x33FFFFFF)).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
            Icon(icon, label, tint = if (active) Color(0xFF07110F) else Color.White, modifier = Modifier.size(26.dp))
        }
        Text(label, color = Color(0xCCFFFFFF), fontSize = 12.sp, modifier = Modifier.padding(top = 5.dp))
    }
}

/** Видео WebRTC в Compose: SurfaceViewRenderer на общем EGL-контексте звонка. */
@Composable
private fun VideoView(track: VideoTrack, mirror: Boolean, modifier: Modifier, overlay: Boolean = false) {
    var view by remember { mutableStateOf<SurfaceViewRenderer?>(null) }
    AndroidView(factory = { ctx ->
        SurfaceViewRenderer(ctx).apply {
            init(Calls.egl.eglBaseContext, null)
            setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
            setEnableHardwareScaler(true)
            setMirror(mirror)
            if (overlay) setZOrderMediaOverlay(true)
            view = this
        }
    }, modifier = modifier, onRelease = { runCatching { it.release() } })
    DisposableEffect(track, view) {
        val v = view
        if (v != null) runCatching { track.addSink(v) }
        onDispose { if (v != null) runCatching { track.removeSink(v) } }
    }
}

/** Мелодия и вибрация входящего звонка, пока он не принят или не отклонён. */
@Composable
private fun Ringer() {
    val context = LocalContext.current
    DisposableEffect(Unit) {
        val tone: Ringtone? = runCatching { RingtoneManager.getRingtone(context, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)) }.getOrNull()
        tone?.audioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        if (Build.VERSION.SDK_INT >= 28) tone?.isLooping = true
        runCatching { tone?.play() }
        val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        runCatching { vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 600, 900), 0)) }
        onDispose { runCatching { tone?.stop() }; runCatching { vibrator?.cancel() } }
    }
}
