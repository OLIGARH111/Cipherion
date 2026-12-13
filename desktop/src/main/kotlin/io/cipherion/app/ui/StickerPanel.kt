package io.cipherion.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Repository
import io.cipherion.app.data.Sticker
import io.cipherion.app.data.favoriteStickers
import io.cipherion.app.data.gifs
import io.cipherion.app.data.toggleFavoriteSticker
import androidx.compose.foundation.combinedClickable
import kotlinx.coroutines.launch

private val panelEmoji = listOf(
    "😀", "😂", "🤣", "😊", "😍", "🥰", "😘", "😎", "🤔", "😴", "😢", "😭", "😡", "🤯", "🥳", "😇",
    "👍", "👎", "👏", "🙏", "🤝", "💪", "👋", "✌️", "🔥", "🎉", "❤️", "💔", "✨", "💎", "🚀", "🌟",
)

/** Кэш на время работы приложения: наборы не меняются от открытия к открытию панели. */
internal object StickerCache {
    var packs: List<Repository.StickerPack>? = null
    val items = mutableMapOf<String, List<Sticker>>()
}

/** Панель под полем ввода: эмодзи и стикеры, как панель смайликов на сайте. */
@Composable
fun EmojiStickerPanel(onEmoji: (String) -> Unit, onSticker: (Sticker) -> Unit) {
    val c = LocalCipher.current
    var tab by rememberSaveable { mutableStateOf(0) }
    Column(Modifier.padding(bottom = 6.dp).fillMaxWidth().glass(RoundedCornerShape(22.dp), c, shadow = false).padding(8.dp)) {
        Row {
            listOf("Эмодзи", "Стикеры").forEachIndexed { i, label ->
                Text(label, color = if (tab == i) c.accent else c.muted, fontWeight = FontWeight.SemiBold, fontSize = 14.sp,
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(if (tab == i) c.accent.copy(alpha = .16f) else c.bg.copy(alpha = 0f)).clickable { tab = i }.padding(horizontal = 14.dp, vertical = 6.dp))
            }
        }
        if (tab == 0) LazyVerticalGrid(GridCells.Fixed(8), Modifier.fillMaxWidth().height(180.dp).padding(top = 6.dp)) {
            items(panelEmoji) { e -> Box(Modifier.aspectRatio(1f).clip(CircleShape).clickable { onEmoji(e) }, contentAlignment = Alignment.Center) { Text(e, fontSize = 24.sp) } }
        } else Stickers(onSticker)
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun Stickers(onSticker: (Sticker) -> Unit) {
    val c = LocalCipher.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current
    val repo = CipherionApp.repo
    var packs by remember { mutableStateOf(StickerCache.packs) }
    var current by rememberSaveable { mutableStateOf("recent") }
    var items by remember { mutableStateOf<List<Sticker>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { if (packs == null) runCatching { repo.stickerPacks() }.onSuccess { StickerCache.packs = it; packs = it } }
    LaunchedEffect(current) {
        items = StickerCache.items[current]; error = null
        runCatching { when (current) { "recent" -> repo.recentStickers(); "favorites" -> repo.favoriteStickers(); "gifs" -> repo.gifs(); else -> repo.packStickers(current) } }
            .onSuccess { StickerCache.items[current] = it; items = it }
            .onFailure { if (items == null) error = humanError(it) }
    }
    LazyRow(Modifier.fillMaxWidth().padding(top = 6.dp), contentPadding = PaddingValues(horizontal = 2.dp)) {
        val tabs = listOf(Repository.StickerPack("recent", "Недавние"), Repository.StickerPack("favorites", "★ Избранные"), Repository.StickerPack("gifs", "GIF")) + packs.orEmpty()
        items(tabs, key = { it.id }) { p ->
            Text(p.title, color = if (current == p.id) c.text else c.muted, fontSize = 13.sp, maxLines = 1,
                modifier = Modifier.padding(end = 4.dp).clip(RoundedCornerShape(50)).background(if (current == p.id) c.text.copy(alpha = .1f) else c.bg.copy(alpha = 0f)).clickable { current = p.id }.padding(horizontal = 10.dp, vertical = 5.dp))
        }
    }
    val list = items
    Box(Modifier.fillMaxWidth().height(200.dp).padding(top = 4.dp), contentAlignment = Alignment.Center) {
        when {
            error != null -> Text(error ?: "", color = c.muted, fontSize = 13.sp)
            list == null -> CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
            list.isEmpty() -> Text(when (current) { "recent" -> "Здесь появятся отправленные стикеры."; "favorites" -> "Удерживайте стикер, чтобы добавить его в избранные."; "gifs" -> "Анимаций пока нет"; else -> "В наборе пока нет стикеров" }, color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(16.dp))
            else -> LazyVerticalGrid(GridCells.Fixed(4), Modifier.fillMaxWidth()) {
                items(list, key = { it.id }) { s ->
                    val url = if (s.path.startsWith("http")) s.path else repo.api.origin + (if (s.path.startsWith("/")) s.path else "/" + s.path)
                    AsyncImage(url, s.label ?: "Стикер", imageLoader = CipherionApp.images, contentScale = ContentScale.Fit,
                        modifier = Modifier.aspectRatio(1f).padding(4.dp).clip(RoundedCornerShape(12.dp)).combinedClickable(onLongClick = {
                            val fav = current == "favorites"
                            scope.launch { runCatching { repo.toggleFavoriteSticker(s.id, !fav) }.onSuccess {
                                toastText(context, if (fav) "Убрано из избранных" else "Добавлено в избранные")
                                StickerCache.items.remove("favorites"); if (fav) items = items?.filterNot { it.id == s.id }
                            }.onFailure { toastText(context, humanError(it)) } }
                        }) { onSticker(s) })
                }
            }
        }
    }
}
