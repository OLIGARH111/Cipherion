package io.cipherion.app.ui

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

/** Кружок: круглая обложка; по нажатию видео открывается в проигрывателе Windows. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun RoundNote(m: Message, onLong: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    Box(Modifier.size(220.dp).clip(CircleShape).background(Color(0xFF1B2430)).combinedClickable(onLongClick = onLong) {
        scope.launch { runCatching { CipherionApp.repo.media.local(m) }.onSuccess { openFile(context, it, m.shownType.ifBlank { "video/mp4" }) }.onFailure { toastText(context, it.message ?: "Файл недоступен") } }
    }, contentAlignment = Alignment.Center) {
        if (m.mediaId != null && !m.sealedMedia) AsyncImage(CipherionApp.repo.api.mediaUrl(m.mediaId), null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.size(220.dp))
        Box(Modifier.size(56.dp).clip(CircleShape).background(Color(0x99000000)), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.PlayArrow, "Смотреть", tint = Color.White, modifier = Modifier.size(32.dp))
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
