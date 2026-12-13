package io.cipherion.app.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File

private fun JSONObject.list(key: String) = optJSONArray(key)?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()

/** Картинка → PNG до 512 px (сервер принимает статичные стикеры только в PNG до 2 МБ); GIF/видео — как есть. */
private suspend fun stickerFile(context: android.content.Context, uri: Uri): Pair<File, String> = withContext(Dispatchers.IO) {
    val type = context.contentResolver.getType(uri).orEmpty()
    val repo = CipherionApp.repo
    if (type == "image/gif" || type.startsWith("video/")) {
        val f = repo.media.fileFor("sticker-${System.currentTimeMillis()}" + if (type == "image/gif") ".gif" else ".mp4")
        context.contentResolver.openInputStream(uri)!!.use { i -> f.outputStream().use { i.copyTo(it) } }
        require(f.length() <= 2 * 1024 * 1024) { "Анимация должна быть не больше 2 МБ" }
        return@withContext f to (if (type == "image/gif") "image/gif" else "video/mp4")
    }
    val src = context.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it) } ?: error("Не удалось открыть картинку")
    val k = 512f / maxOf(src.width, src.height)
    val bmp = if (k < 1f) Bitmap.createScaledBitmap(src, (src.width * k).toInt().coerceAtLeast(1), (src.height * k).toInt().coerceAtLeast(1), true) else src
    val f = repo.media.fileFor("sticker-${System.currentTimeMillis()}.png")
    f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    f to "image/png"
}

@Composable
private fun StickerThumb(s: JSONObject, modifier: Modifier = Modifier) {
    val repo = CipherionApp.repo
    val path = s.optString("still").ifBlank { null }?.takeIf { it != "null" } ?: s.optString("url").ifBlank { "/api/stickers/" + s.optString("id") + "/file" }
    coil3.compose.AsyncImage(if (path.startsWith("http")) path else repo.api.origin + path, s.optString("label"), imageLoader = CipherionApp.images,
        contentScale = ContentScale.Fit, modifier = modifier)
}

/** «Стикеры и эмодзи»: свои наборы и каталог (public/stickers.js). */
@Composable
fun StickerStudioPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var mine by remember { mutableStateOf<List<JSONObject>?>(null) }
    var catalog by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var q by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var open by remember { mutableStateOf<String?>(null) }
    var creating by remember { mutableStateOf(false) }
    LaunchedEffect(tick) {
        runCatching { repo.api.arr("/packs?mode=mine").let { a -> (0 until a.length()).map { a.getJSONObject(it) } } }
            .onSuccess { mine = it.filter { p -> p.optString("author") == repo.me?.id }; error = null }.onFailure { error = humanError(it) }
    }
    LaunchedEffect(q, tick) {
        kotlinx.coroutines.delay(250)
        catalog = runCatching { repo.api.arr("/packs?q=" + java.net.URLEncoder.encode(q.trim(), "UTF-8")).let { a -> (0 until a.length()).map { a.getJSONObject(it) } } }.getOrDefault(emptyList())
    }
    open?.let { id -> PackEditor(id) { open = null; tick++; StickerCache.packs = null }; return }
    SettingsPageFrame("Стикеры и эмодзи", onClose) {
        val list = mine
        if (list == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Caption("Мои наборы")
        Group {
            list.forEachIndexed { i, p ->
                if (i > 0) RowDivider()
                NavRow(p.optString("title"), p.optInt("count").toString(), (if (p.optString("kind") == "emoji") "Эмодзи" else "Стикеры") + " · " + (if (p.optString("visibility") == "public") "публичный" else "личный")) { open = p.getString("id") }
            }
            if (list.isNotEmpty()) RowDivider()
            NavRow("Создать набор") { creating = true }
        }
        Hint("Статичные стикеры — PNG с прозрачным фоном, анимированные — GIF или короткое видео до 2 МБ. В наборе до 200 элементов.")
        Caption("Каталог")
        InputField(null, q, { q = it }, "Поиск наборов")
        Group {
            catalog.filter { it.optString("author") != repo.me?.id }.forEachIndexed { i, p ->
                if (i > 0) RowDivider()
                Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(p.optString("title"), color = c.text, fontSize = 14.sp)
                        Text(p.optInt("count").toString() + " шт.", color = c.muted, fontSize = 12.sp)
                    }
                    val installed = p.optInt("installed") == 1 || p.optBoolean("installed")
                    TextButton({ scope.act(context, if (installed) "Набор убран" else "Набор добавлен") {
                        repo.api.call("/packs/" + p.getString("id") + "/install", if (installed) "DELETE" else "POST", JSONObject()); StickerCache.packs = null; tick++
                    } }) { Text(if (installed) "Убрать" else "Добавить", color = if (installed) c.muted else c.accent, fontSize = 13.sp) }
                }
            }
        }
    }
    if (creating) {
        var title by remember { mutableStateOf("") }
        var emoji by remember { mutableStateOf(false) }
        AlertDialog(onDismissRequest = { creating = false }, containerColor = MenuBg,
            title = { Text("Новый набор", color = c.text) },
            text = { Column { InputField("Название", title, { title = it.take(80) }); Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { Chip("Стикеры", !emoji) { emoji = false }; Chip("Эмодзи", emoji) { emoji = true } } } },
            confirmButton = { TextButton({
                creating = false
                scope.act(context) { open = repo.api.obj("/packs", "POST", JSONObject().put("title", title.trim()).put("kind", if (emoji) "emoji" else "sticker")).getString("id"); tick++ }
            }, enabled = title.isNotBlank()) { Text("Создать", color = c.accent) } },
            dismissButton = { TextButton({ creating = false }) { Text("Отмена", color = c.muted) } })
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PackEditor(id: String, onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var pack by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    var label by remember { mutableStateOf("") }
    var emoji by remember { mutableStateOf("") }
    var item by remember { mutableStateOf<JSONObject?>(null) }
    var removePack by remember { mutableStateOf(false) }
    LaunchedEffect(tick) { runCatching { repo.api.obj("/packs/$id") }.onSuccess { pack = it; error = null }.onFailure { error = humanError(it) } }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        busy = true
        scope.act(context, "Стикеры добавлены") {
            try {
                for (u in uris) {
                    val (f, type) = stickerFile(context, u)
                    val media = repo.media.upload(f, type, f.name, false).getString("id"); f.delete()
                    repo.api.call("/packs/$id/items", "POST", JSONObject().put("media", media).put("label", label.ifBlank { "Стикер" }).put("emoji", emoji))
                }
                tick++
            } finally { busy = false }
        }
    }
    SettingsPageFrame(pack?.optString("title") ?: "Набор", onClose) {
        val p = pack
        if (p == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        val items = p.list("items")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
            items.forEach { s -> StickerThumb(s, Modifier.size(76.dp).clip(RoundedCornerShape(12.dp)).background(c.text.copy(alpha = .05f)).clickable { item = s }) }
            Box(Modifier.size(76.dp).clip(RoundedCornerShape(12.dp)).background(c.text.copy(alpha = .08f)).clickable(enabled = !busy) { pick.launch("image/*") }, contentAlignment = Alignment.Center) {
                Text(if (busy) "…" else "+", color = c.text, fontSize = 28.sp)
            }
        }
        Hint("Нажмите «+», чтобы выбрать картинки (PNG, GIF). Нажмите на стикер, чтобы сделать его обложкой или удалить.")
        InputField("Подпись новых стикеров", label, { label = it.take(80) }, "Стикер")
        InputField("Эмодзи для поиска", emoji, { emoji = it.take(16) }, "😀")
        Caption("Набор")
        var title by remember(p) { mutableStateOf(p.optString("title")) }
        var description by remember(p) { mutableStateOf(p.optString("description")) }
        InputField("Название", title, { title = it.take(80) })
        InputField("Описание", description, { description = it.take(500) }, singleLine = false)
        val public = p.optString("visibility") == "public"
        Group {
            ToggleRow("Публичный набор", public, "Виден в каталоге всем пользователям") { v ->
                scope.act(context) { repo.api.call("/packs/$id", "PATCH", JSONObject().put("visibility", if (v) "public" else "private")); tick++ }
            }
        }
        PrimaryButton("Сохранить") { scope.act(context, "Сохранено") { repo.api.call("/packs/$id", "PATCH", JSONObject().put("title", title).put("description", description)); tick++ } }
        PrimaryButton("Удалить набор", danger = true) { removePack = true }
    }
    item?.let { s ->
        AlertDialog(onDismissRequest = { item = null }, containerColor = MenuBg,
            title = { Text(s.optString("label").ifBlank { "Стикер" }, color = c.text) },
            text = { StickerThumb(s, Modifier.size(140.dp)) },
            confirmButton = { TextButton({ item = null; scope.act(context, "Обложка выбрана") { repo.api.call("/packs/$id", "PATCH", JSONObject().put("cover", s.getString("id"))) } }) { Text("Сделать обложкой", color = c.accent) } },
            dismissButton = { TextButton({ item = null; scope.act(context, "Удалено") { repo.api.call("/stickers/item", "DELETE", JSONObject().put("id", s.getString("id"))); tick++ } }) { Text("Удалить", color = c.danger) } })
    }
    if (removePack) AlertDialog(onDismissRequest = { removePack = false }, containerColor = MenuBg,
        title = { Text("Удалить набор?", color = c.text) },
        text = { Text("Стикеры этого набора пропадут у всех, кто его добавил.", color = c.muted) },
        confirmButton = { TextButton({ removePack = false; scope.act(context, "Набор удалён") { repo.api.call("/packs/$id", "DELETE", JSONObject()); onClose() } }) { Text("Удалить", color = c.danger) } },
        dismissButton = { TextButton({ removePack = false }) { Text("Отмена", color = c.muted) } })
}

