package io.cipherion.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import coil3.compose.AsyncImage
import io.cipherion.app.CipherionApp
import org.json.JSONObject

/** Обои из public/wallpapers.js. Системные и ИИ-обои рисуются тем же узором, что на сайте (WallpaperArt); «живые» — неподвижным кадром. */
class WallpaperPreset(val id: String, val name: String, val colors: List<String>, val light: Boolean = false)

val SystemWallpapers = listOf(
    WallpaperPreset("aurora", "Северное сияние", listOf("#06141b", "#0b2e33", "#2de1a4", "#7b5cff")),
    WallpaperPreset("emerald", "Изумрудные волны", listOf("#04201a", "#0b3d30", "#1fb57d", "#9bf0c8")),
    WallpaperPreset("sunset", "Закат", listOf("#2b1055", "#7597de", "#ff7e5f", "#feb47b")),
    WallpaperPreset("cosmos", "Глубокий космос", listOf("#05060f", "#151a3a", "#6a5cff", "#ff6ec7")),
    WallpaperPreset("peach", "Персик", listOf("#fff1e0", "#ffd1b3", "#ffb3c6", "#c3b5ff"), true),
    WallpaperPreset("lagoon", "Лагуна", listOf("#002f38", "#07575b", "#3fb6b2", "#c4dfe6")),
    WallpaperPreset("city", "Огни города", listOf("#0d0a1a", "#1d1438", "#ffb347", "#ff5e8a")),
    WallpaperPreset("crystal", "Кристалл", listOf("#0f2027", "#203a43", "#2c5364", "#7fd8ff")),
    WallpaperPreset("lavender", "Лаванда", listOf("#f6f0ff", "#e3d6ff", "#a88bff", "#ff9fd6"), true),
    WallpaperPreset("desert", "Пустыня", listOf("#ffe8c7", "#ffd29c", "#e08a5a", "#fff4d6"), true),
    WallpaperPreset("neon", "Неон", listOf("#07040f", "#1a0b2e", "#00e5ff", "#ff2bd6")),
    WallpaperPreset("mint", "Мята", listOf("#effff8", "#cdf5e5", "#5fd4a8", "#2a9d8f"), true),
)

/** «Живые» обои сайта; здесь — их неподвижный кадр. id «theme» берёт цвета текущей темы. */
val LiveWallpapers = listOf(
    WallpaperPreset("theme", "Под цвет темы", emptyList()),
    WallpaperPreset("aurora", "Живое сияние", listOf("#06141b", "#0b2e33", "#2de1a4", "#7b5cff")),
    WallpaperPreset("lava", "Лава", listOf("#1a0505", "#3d0d0d", "#ff5f2e", "#ffb347")),
    WallpaperPreset("ocean", "Океан", listOf("#021526", "#03346e", "#2fb7ff", "#6eacda")),
    WallpaperPreset("neon", "Неоновый дым", listOf("#07040f", "#1a0b2e", "#00e5ff", "#ff2bd6")),
    WallpaperPreset("bloom", "Цветение", listOf("#fff1f6", "#ffe3ec", "#ff9ec7", "#b9a7ff"), true),
)

private fun color(s: String): Color = runCatching { Color(android.graphics.Color.parseColor(s)) }.getOrDefault(Color.Black)

/** Значение настройки (`settings.wallpaper` или `settings.chatWallpapers[chat]`). */
fun wallpaperValue(settings: JSONObject, chat: String?): Any? =
    chat?.let { settings.optJSONObject("chatWallpapers")?.opt(it) }?.takeIf { it != JSONObject.NULL } ?: settings.opt("wallpaper")?.takeIf { it != JSONObject.NULL }

/** Четыре цвета обоев или null для фото/неизвестного. */
fun wallpaperColors(value: Any?, c: CipherColors): List<Color>? {
    val o = value as? JSONObject ?: return null
    return when (o.optString("kind")) {
        "preset" -> SystemWallpapers.firstOrNull { it.id == o.optString("id") }?.colors?.map(::color)
        "live" -> if (o.optString("id") == "theme") listOf(c.bg, mix(c.bg, c.accent, .3f), c.accent, c.ambient.copy(alpha = 1f))
            else LiveWallpapers.firstOrNull { it.id == o.optString("id") }?.colors?.map(::color)
        "ai" -> o.optJSONArray("colors")?.let { a -> (0 until a.length()).map { color(a.optString(it)) } }?.takeIf { it.size >= 4 }
        else -> null
    }
}

private fun photoOf(value: Any?): String? = when (value) {
    is String -> value
    is JSONObject -> value.optString("src").takeIf { value.optString("kind") == "photo" && it.isNotBlank() }
    else -> null
}

fun Modifier.wallpaperFill(colors: List<Color>): Modifier = this.background(Brush.linearGradient(listOf(colors[0], colors[1]), start = Offset.Zero, end = Offset(0f, Float.POSITIVE_INFINITY))).drawBehind {
    val r = maxOf(size.width, size.height)
    drawRect(Brush.radialGradient(listOf(colors[2].copy(alpha = .62f), Color.Transparent), center = Offset(size.width * .22f, size.height * .2f), radius = r * .6f))
    drawRect(Brush.radialGradient(listOf(colors[3].copy(alpha = .55f), Color.Transparent), center = Offset(size.width * .82f, size.height * .78f), radius = r * .62f))
}

/** Слой обоев под чатом. Ничего не рисует, если обои не выбраны. */
@Composable
fun ChatWallpaper(value: Any?) {
    val c = LocalCipher.current
    val dim = ((value as? JSONObject)?.optDouble("dim", 0.0) ?: 0.0).coerceIn(0.0, .7).toFloat()
    val colors = wallpaperColors(value, c)
    val photo = photoOf(value)
    if (colors == null && photo == null) return
    Box(Modifier.fillMaxSize()) {
        val art = wallpaperSpec(value)
        if (art != null) { Box(Modifier.fillMaxSize().wallpaperFill(colors ?: listOf(Color.Black, Color.Black, Color.Black, Color.Black))); WallpaperArt(art, Modifier.fillMaxSize()) }
        else if (colors != null) Box(Modifier.fillMaxSize().wallpaperFill(colors))
        else AsyncImage(model = CipherionApp.repo.api.origin + photo, contentDescription = null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        if (dim > 0) Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = dim)))
    }
}
