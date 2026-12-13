package io.cipherion.app.ui

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.Brush
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Calls
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Message
import io.cipherion.app.data.MiniAppLaunch
import kotlinx.coroutines.launch

// ---------- звонки (см. data/Calls.kt) ----------

@Composable
fun rememberCallPermissions(): (Boolean, () -> Unit) -> Unit = { _, then -> then() }

@Composable
fun rememberStartCall(): (Chat, Boolean) -> Unit {
    val context = LocalContext.current
    return { _, _ -> toastText(context, Calls.UNAVAILABLE) }
}

@Composable
fun rememberJoinRoom(): (Chat) -> Unit {
    val context = LocalContext.current
    return { _ -> toastText(context, Calls.UNAVAILABLE) }
}

@Composable
fun CallOverlay() {}

// ---------- кружки ----------

/**
 * Кружок, как в Android-версии: в ленте играет беззвучно по кругу, по нажатию увеличивается и играет
 * со звуком с начала, вокруг — кольцо прогресса; повторное нажатие — пауза.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun RoundNote(m: Message, onLong: () -> Unit) {
    val c = LocalCipher.current
    val key = m.clientId ?: m.id
    val active = RoundPlayback.active == key
    val (file, _) = rememberLocalFile(m)
    val size by androidx.compose.animation.core.animateDpAsState(if (active) 320.dp else 200.dp, androidx.compose.animation.core.tween(260), label = "round")
    val autoplay = motionOn()
    // Свой проигрыватель на каждое состояние: беззвучный повтор в ленте или со звуком, когда открыт.
    val player = remember(file, active) { file?.let { io.cipherion.app.media.FfPlayer(it, maxSide = 640, muted = !active, loop = !active) } }
    androidx.compose.runtime.DisposableEffect(player) {
        if (player != null) { if (active || autoplay) player.play() else player.prepare() }
        onDispose { player?.release() }
    }
    LaunchedEffect(active, player?.ended) { if (active && player?.ended == true) RoundPlayback.active = null }
    Box(Modifier.padding(bottom = 5.dp).size(size + 12.dp), contentAlignment = Alignment.Center) {
        if (active && player != null) androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
            val w = 2.4f * this.size.minDimension / 100f
            drawCircle(Color.White.copy(alpha = .18f), this.size.minDimension / 2 - w, style = androidx.compose.ui.graphics.drawscope.Stroke(w))
            drawArc(c.accent, -90f, 360f * player.progress, false, androidx.compose.ui.geometry.Offset(w, w), androidx.compose.ui.geometry.Size(this.size.width - 2 * w, this.size.height - 2 * w),
                style = androidx.compose.ui.graphics.drawscope.Stroke(w, cap = androidx.compose.ui.graphics.StrokeCap.Round))
        }
        Box(Modifier.size(size).clip(CircleShape)
            .background(Brush.radialGradient(listOf(androidx.compose.ui.graphics.lerp(Color(0xFF2A3A33), c.accent, .3f), Color(0xFF141C18))))
            .combinedClickable(interactionSource = null, indication = null, onLongClick = onLong, onClick = {
                when {
                    !active -> { VoicePlayer.stop(); RoundPlayback.active = key }
                    player == null -> Unit
                    else -> player.toggle()
                }
            }), contentAlignment = Alignment.Center) {
            if (player != null) io.cipherion.app.ui.FfVideoFrame(player, Modifier.fillMaxSize(), crop = true)
            else if (m.mediaId != null && !m.sealedMedia) AsyncImage(CipherionApp.repo.api.mediaUrl(m.mediaId), null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            if (player == null || (active && !player.playing) || (!active && !autoplay)) Box(Modifier.size(56.dp).clip(CircleShape).background(Color(0x99000000)), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.PlayArrow, "Смотреть", tint = Color.White, modifier = Modifier.size(32.dp))
            }
        }
    }
}

// ---------- мини-приложения ----------

/** Мини-приложения пока открываются в браузере: встроенного браузера в приложении для компьютера нет. */
@Composable
fun MiniAppScreen(launch: MiniAppLaunch, onClose: () -> Unit) {
    val c = LocalCipher.current
    val url = if (launch.url.startsWith("http")) launch.url else CipherionApp.repo.api.origin + launch.url
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg,
        title = { Text("Мини-приложение «${launch.botName}»", color = c.text) },
        text = { Text("Мини-приложения в версии для компьютера открываются в браузере.", color = c.muted) },
        confirmButton = { TextButton({ android.content.desktopOpen(android.net.Uri.parse(url)); onClose() }) { Text("Открыть в браузере", color = c.accent) } },
        dismissButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } })
}

// ---------- QR-коды ----------

/** Сканировать QR-код камерой на компьютере нельзя: показываем подсказку. */
@Composable
fun rememberQrScanner(onResult: (String?) -> Unit): () -> Unit {
    val context = LocalContext.current
    return { toastText(context, "Отсканируйте этот QR-код телефоном с Cipherion"); onResult(null) }
}
