package io.cipherion.app.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance

/**
 * Цвета Cipherion — те же значения, что вычисляет браузер для веб-версии
 * (public/theme.css, cipherion.css, liquid-glass.css; тема «Cipherion», тёмная).
 */
@Immutable
data class CipherColors(
    val bg: Color, val text: Color, val muted: Color, val accent: Color, val onAccent: Color,
    /** Стеклянные «острова»: шапка, поле ввода, пузырь собеседника (--surface). */
    val glass: Color,
    /** Тонкая обводка стекла (--ci-hairline). */
    val hairline: Color,
    /** Пузырь своего сообщения (--ci-out: градиент) и его обводка. */
    val outTop: Color, val outBottom: Color, val outLine: Color,
    val metaIn: Color, val metaOut: Color, val tick: Color,
    /** Нижняя навигация (--nav). */
    val nav: Color, val navLine: Color,
    /** Мягкое свечение фона (.ambient). */
    val ambient: Color,
    val danger: Color, val line: Color, val badgeText: Color,
    /** Текст на своём пузыре (у ярких тем — «ink» из themes в settings.js). */
    val outText: Color = text,
    /** Небо ярких тем (--theme-sky): пятна цвета на фоне. */
    val sky: List<Pair<androidx.compose.ui.geometry.Offset, Color>> = emptyList(),
    val light: Boolean = false,
)

val DarkCipher = CipherColors(
    bg = Color(0xFF0B1716), text = Color(0xFFE0ECE7), muted = Color(0xFF839B93), accent = Color(0xFF83D9B5), onAccent = Color(0xFF0B1716),
    glass = Color(0xA616241F), hairline = Color(0x2E9CDEC0),
    outTop = Color(0xFF3B6556), outBottom = Color(0xFF254239), outLine = Color(0x4D83D9B5),
    metaIn = Color(0xFFA8BBB5), metaOut = Color(0xFFAAE1CA), tick = Color(0xFF96DFC0),
    nav = Color(0xB31C1F1E), navLine = Color(0x1FFFFFFF),
    ambient = Color(0x3A255C49),
    danger = Color(0xFFF06A6A), line = Color(0x13B2E7CC), badgeText = Color(0xFF12382C),
)

/** Светлая тема веб-версии (body.light). */
val LightCipher = CipherColors(
    bg = Color(0xFFF1F6F3), text = Color(0xFF10201C), muted = Color(0xFF6B8079), accent = Color(0xFF1F8F62), onAccent = Color.White,
    glass = Color(0xDBFFFFFF), hairline = Color(0x241F8F62),
    outTop = Color(0xFFCDEFDF), outBottom = Color(0xFFB9E5D0), outLine = Color(0x4D1F8F62),
    metaIn = Color(0xFF6B8079), metaOut = Color(0xFF19724E), tick = Color(0xFF19724E),
    nav = Color(0xD9FFFFFF), navLine = Color(0x14000000),
    ambient = Color(0x2E83D9B5),
    danger = Color(0xFFD23B3B), line = Color(0x14000000), badgeText = Color.White, light = true,
)

/** Цвета авторов и аватаров: [data-tone] в cipherion.css. */
val AvatarTones = listOf(
    Color(0xFFF07D6E) to Color(0xFFC03A56), Color(0xFFEBA04A) to Color(0xFFB9601A), Color(0xFF9A8AF5) to Color(0xFF5D43CF),
    Color(0xFF43C486) to Color(0xFF1D7F50), Color(0xFF36C2B6) to Color(0xFF167F7B), Color(0xFF56AEF2) to Color(0xFF2A6FCA),
    Color(0xFFE07CCB) to Color(0xFFA63F93),
)
val ToneColors = listOf(Color(0xFFFF9488), Color(0xFFFFBB6B), Color(0xFFBCAEFF), Color(0xFF78E0A4), Color(0xFF5FDCD2), Color(0xFF86C5FF), Color(0xFFF39BE0))

/** Тот же хеш, что `tone()` в public/ui.js: h = h*31 + codePoint (uint32) % 7. */
fun tone(name: String?): Int {
    var h = 0L
    val s = name ?: ""
    var i = 0
    while (i < s.length) { val cp = s.codePointAt(i); h = (h * 31 + cp) and 0xFFFFFFFFL; i += Character.charCount(cp) }
    return (h % 7).toInt()
}

val LocalCipher = staticCompositionLocalOf { DarkCipher }

/** Размер текста сообщений («Размер текста» в «Оформлении», 12–20). */
val LocalMessageFont = staticCompositionLocalOf { 15 }

/** Веб-версия по умолчанию тёмная — нативная тоже. */
@Composable
fun CipherionTheme(dark: Boolean = true, content: @Composable () -> Unit) = CipherionTheme(if (dark) DarkCipher else LightCipher, content)

@Composable
fun CipherionTheme(c: CipherColors, content: @Composable () -> Unit) {
    val scheme = if (!c.light) darkColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = mix(c.bg, Color.White, .05f), onSurface = c.text, onBackground = c.text, surfaceVariant = mix(c.bg, Color.White, .09f), onSurfaceVariant = c.muted, error = c.danger, surfaceContainerHigh = mix(c.bg, Color.White, .06f))
        else lightColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = Color.White, onSurface = c.text, onBackground = c.text, onSurfaceVariant = c.muted, error = c.danger)
    CompositionLocalProvider(LocalCipher provides c) { MaterialTheme(colorScheme = scheme, content = content) }
}

fun mix(a: Color, b: Color, t: Float) = Color(a.red + (b.red - a.red) * t, a.green + (b.green - a.green) * t, a.blue + (b.blue - a.blue) * t, a.alpha + (b.alpha - a.alpha) * t)

private fun hex(s: String): Color {
    val h = s.removePrefix("#")
    val v = h.toLong(16)
    return if (h.length == 8) Color(((v and 0xFF) shl 24) or (v shr 8)) else Color(0xFF000000 or v)
}

/** Тема сайта: [bg, accent, glow, surface (r,g,b), яркая: (небо, градиент пузыря, ink)]. */
class WebTheme(val bg: String, val accent: String, val glow: String, val surface: String? = null,
               val sky: List<Pair<Pair<Float, Float>, String>> = emptyList(), val bubble: List<String> = emptyList(), val ink: String? = null)

private fun vivid(bg: String, accent: String, glow: String, surface: String, sky: List<Pair<Pair<Float, Float>, String>>, bubble: List<String>, ink: String) = WebTheme(bg, accent, glow, surface, sky, bubble, ink)
private infix fun Float.at(y: Float) = this to y

/** Те же темы, что `themes` в public/settings.js (имена — ключи настройки `theme`). */
val WebThemes: Map<String, WebTheme> = linkedMapOf(
    "Emerald" to WebTheme("#0b1716", "#83d9b5", "#255c493a"),
    "Black" to WebTheme("#101112", "#c0c9cd", "#45515b30"),
    "White" to WebTheme("#eaf0ed", "#287653", "#a9c4b966"),
    "Rose" to WebTheme("#251b25", "#edb1ce", "#a9558644"),
    "Bronze" to WebTheme("#211b16", "#d7ae7a", "#a074433a"),
    "Blue" to WebTheme("#121c29", "#8bbce9", "#426caa3a"),
    "Purple" to WebTheme("#20182b", "#c3a7ef", "#8858ba40"),
    "Red" to WebTheme("#281619", "#ea9fa5", "#ac34443a"),
    "Sunset" to WebTheme("#281c27", "#f4ba9d", "#d869544a"),
    "Aurora" to WebTheme("#111e29", "#a7e5d5", "#556dc14a"),
    "Midnight" to WebTheme("#0c1020", "#92a6ef", "#273b6940"),
    "Neon" to WebTheme("#10151e", "#69fbd3", "#17ccab40"),
    "Emerald VIP" to WebTheme("#061b16", "#55edb8", "#23d6a340", null, listOf((1f at 0f) to "#23d6a355", (0f at 1f) to "#0a7a5a66"), listOf("#6af5c4", "#23c48f"), "#03251a"),
    "Diamond Glass" to WebTheme("#101b25", "#c4efff", "#95deff40", null, listOf((0f at 0f) to "#95deff55", (1f at 1f) to "#c4efff33"), listOf("#e2f8ff", "#9fdcff"), "#0a2433"),
    "Golden Glass" to WebTheme("#20190a", "#f6d37e", "#d9aa3340", null, listOf((1f at 0f) to "#f6d37e55", (0f at 1f) to "#d9893355"), listOf("#ffe49a", "#f2b84b"), "#2a1c02"),
    "Aurora VIP" to WebTheme("#10182b", "#b3a3ff", "#b956db40", null, listOf((0f at 0f) to "#b3a3ff55", (1f at 1f) to "#ff7ad955", (1f at 0f) to "#5ce1ff33"), listOf("#b3a3ff", "#ff9ad9"), "#1d0f33"),
    "Cosmic" to WebTheme("#100e21", "#a492ff", "#7546ca40", null, listOf((0f at 1f) to "#7546ca66", (1f at 0f) to "#2b6bff47"), listOf("#a492ff", "#6d7dff"), "#120a2e"),
    "Ночь тыкв" to WebTheme("#140b1f", "#ff9a3d", "#ff8a2b40", "34,20,44"),
    "Зелье" to WebTheme("#0a1a10", "#a6e85f", "#6fd14a40", "18,38,24"),
    "Закат" to vivid("#1d0f24", "#ffb36b", "#ff6a8a40", "46,20,48", listOf((1f at 0f) to "#ff8a3d70", (0f at .45f) to "#ff3d8a55", (.6f at 1.1f) to "#7b2ff770"), listOf("#ffb26b", "#ff5f8f"), "#2b0716"),
    "Океан" to vivid("#061a2e", "#5fd4ff", "#1f8bff40", "10,38,62", listOf((1f at 0f) to "#00c6ff60", (0f at 1f) to "#0062ff66", (.3f at .4f) to "#00ffd126"), listOf("#4fe0ff", "#3d82ff"), "#021a33"),
    "Киберпанк" to vivid("#120a24", "#ff5fdc", "#00e5ff40", "34,16,56", listOf((0f at 0f) to "#ff2bd666", (1f at 1f) to "#00e5ff55", (.8f at .2f) to "#7a2bff55"), listOf("#ff7ae0", "#9d8cff", "#5ce1ff"), "#1a0530"),
    "Северное сияние" to vivid("#06191c", "#7dffc4", "#39ffb040", "12,40,42", listOf((0f at 0f) to "#2bff9a4d", (1f at .1f) to "#2bd9ff47", (.5f at 1.1f) to "#a24bff66"), listOf("#6dffb8", "#4fd8ff", "#b48bff"), "#06221f"),
    "Тропики" to vivid("#0a1f18", "#ffe066", "#3dffb040", "16,44,34", listOf((1f at 0f) to "#ffe0664d", (0f at 1f) to "#00d68f66", (1f at 1f) to "#ff7a5947"), listOf("#ffe066", "#7cf29a"), "#12300f"),
    "Галактика" to vivid("#0d0820", "#c9a4ff", "#ff6ad540", "28,18,52", listOf((0f at 0f) to "#6a3dff70", (1f at 1f) to "#ff4fa860", (1f at 0f) to "#2bb6ff47"), listOf("#a77bff", "#ff6ad5"), "#1a0533"),
    "Лава" to vivid("#1c0a08", "#ff9a4c", "#ff3d2e40", "48,18,14", listOf((.5f at 1.1f) to "#ff3d2e66", (1f at 0f) to "#ffb03b4d", (0f at .3f) to "#b0105066"), listOf("#ffc04d", "#ff5a2b"), "#2a0800"),
    "Зимняя ночь" to vivid("#070d24", "#9fd2ff", "#6ab7ff40", "16,26,60", listOf((1f at 0f) to "#5b8cff66", (0f at 1f) to "#7a5cff55", (.4f at .4f) to "#9fe7ff1f"), listOf("#d6ecff", "#8ab8ff"), "#0a1838"),
    "Ёлка" to vivid("#06180f", "#ffd166", "#2f9e6a40", "12,40,26", listOf((1f at 0f) to "#ffd16640", (0f at 1f) to "#1f8a4c77", (1f at 1f) to "#c9302c55"), listOf("#ffe28a", "#f2b84b"), "#2a1c02"),
    "Сакура" to vivid("#24131f", "#ffb3d9", "#ff8fc840", "52,26,44", listOf((1f at 0f) to "#ff8fc866", (0f at .4f) to "#ffd1e833", (.3f at 1.1f) to "#b06cff55"), listOf("#ffd0e7", "#ff8fc8"), "#3a0d26"),
)

/** Старые имена тем (сохранённые настройки продолжают работать). */
private val ThemeAliases = mapOf("Emerald Glass" to "Emerald", "Obsidian" to "Black", "Pure White" to "White", "Rose Glass" to "Rose", "Sapphire" to "Blue", "Amethyst" to "Purple", "Ruby" to "Red")

/** Что предлагает «Оформление» (themeGroups в settings.js). */
val ThemeGroups = listOf(
    "Яркие" to listOf("Закат", "Океан", "Киберпанк", "Северное сияние", "Тропики", "Галактика", "Лава", "Сакура"),
    "Классические" to listOf("Emerald", "Black", "White"),
    "VIP" to listOf("Emerald VIP", "Diamond Glass", "Golden Glass", "Aurora VIP", "Cosmic"),
    "Сезонные" to listOf("Зимняя ночь", "Ёлка", "Ночь тыкв", "Зелье"),
)
val ThemeLabels = mapOf("Emerald" to "Изумруд", "Black" to "Обсидиан", "White" to "Светлая")
val VipThemes = setOf("Emerald VIP", "Diamond Glass", "Golden Glass", "Aurora VIP", "Cosmic")

fun themeName(settings: org.json.JSONObject): String {
    val n = settings.optString("theme").ifBlank { "Emerald" }
    return ThemeAliases[n] ?: n.takeIf { it in WebThemes } ?: "Emerald"
}
fun isLightTheme(settings: org.json.JSONObject) = themeName(settings) == "White" || settings.optBoolean("lightMode")

/** Цвета приложения по настройкам аккаунта — как applyTheme() на сайте (тема, свой акцент, фон, текст). */
fun themeColors(settings: org.json.JSONObject): CipherColors {
    val name = themeName(settings)
    val custom = { key: String -> settings.optString(key).takeIf { Regex("^#[0-9a-fA-F]{6}$").matches(it) }?.let(::hex) }
    if (name == "Emerald" && settings.optBoolean("lightMode")) return themeColors(org.json.JSONObject(settings.toString()).put("theme", "White"))
    if (name != "White" && settings.optBoolean("lightMode")) {
        val dark = themeColors(org.json.JSONObject(settings.toString()).apply { remove("lightMode"); remove("customBackground"); remove("textColor") })
        return lightVariant(dark, custom("customBackground"), custom("textColor"))
    }
    if (name == "White") {
        val accent = custom("accent") ?: LightCipher.accent
        return LightCipher.copy(accent = accent, tick = accent, metaOut = accent, bg = custom("customBackground") ?: LightCipher.bg, text = custom("textColor") ?: LightCipher.text)
    }
    if (name == "Emerald" && listOf("accent", "customBackground", "textColor").all { custom(it) == null }) return DarkCipher
    val t = WebThemes.getValue(name)
    val bg = custom("customBackground") ?: hex(t.bg)
    val accent = custom("accent") ?: hex(t.accent)
    val text = custom("textColor") ?: DarkCipher.text
    val surface = (t.surface ?: "22,36,31").split(",").map { it.trim().toInt() }
    val glass = Color(surface[0], surface[1], surface[2], 0xA6)
    val bubble = t.bubble.map(::hex)
    val ink = t.ink?.let(::hex)
    return DarkCipher.copy(
        bg = bg, text = text, accent = accent, onAccent = bg,
        glass = glass, hairline = accent.copy(alpha = .18f),
        outTop = bubble.firstOrNull() ?: mix(bg, accent, .4f), outBottom = bubble.lastOrNull() ?: mix(bg, accent, .22f), outLine = accent.copy(alpha = .3f),
        metaOut = ink?.copy(alpha = .72f) ?: mix(text, accent, .5f), tick = ink ?: mix(text, accent, .7f), outText = ink ?: text,
        ambient = hex(t.glow), badgeText = bg, line = accent.copy(alpha = .08f),
        sky = t.sky.map { (at, col) -> androidx.compose.ui.geometry.Offset(at.first, at.second) to hex(col) },
    )
}

/**
 * Светлый вариант любой темы: тот же акцент и то же «небо», но на светлом фоне.
 * Акцент притемняется, пока на белом не станет читаемым; пузыри — светлые оттенки акцента.
 */
private fun lightVariant(d: CipherColors, customBg: Color?, customText: Color?): CipherColors {
    val raw = d.accent
    var acc = raw
    repeat(10) { if (acc.luminance() > .2f) acc = mix(acc, Color.Black, .14f) }
    val ink = Color(0xFF12201C)
    val bg = customBg ?: mix(Color(0xFFF7F9F8), raw, .11f)
    // У ярких тем свой градиент пузыря; у классических пузырь — светлый оттенок акцента.
    val vivid = d.outTop.luminance() > .3f
    val bubbleA = if (vivid) d.outTop else mix(Color.White, raw, .55f); val bubbleB = if (vivid) d.outBottom else mix(Color.White, raw, .8f)
    return LightCipher.copy(
        bg = bg, text = customText ?: mix(ink, acc, .12f), muted = mix(Color(0xFF6B7A76), acc, .25f),
        accent = acc, onAccent = Color.White,
        glass = mix(Color.White, raw, .05f).copy(alpha = .86f), hairline = acc.copy(alpha = .16f),
        outTop = mix(Color.White, bubbleA, .42f), outBottom = mix(Color.White, bubbleB, .58f), outLine = acc.copy(alpha = .28f),
        metaIn = Color(0xFF6B7A76), metaOut = mix(ink, acc, .55f), tick = acc, outText = ink,
        nav = Color.White.copy(alpha = .85f), navLine = Color(0x14000000),
        ambient = raw.copy(alpha = .26f), line = acc.copy(alpha = .1f), badgeText = Color.White,
        sky = d.sky.map { (at, col) -> at to col.copy(alpha = col.alpha * .55f) },
    )
}
