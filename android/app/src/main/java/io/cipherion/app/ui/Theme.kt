package io.cipherion.app.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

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
    danger = Color(0xFFD23B3B), line = Color(0x14000000), badgeText = Color.White,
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

/** Веб-версия по умолчанию тёмная — нативная тоже. */
@Composable
fun CipherionTheme(dark: Boolean = true, content: @Composable () -> Unit) {
    val c = if (dark) DarkCipher else LightCipher
    val scheme = if (dark) darkColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = Color(0xFF15231F), onSurface = c.text, onBackground = c.text, surfaceVariant = Color(0xFF1C2D28), onSurfaceVariant = c.muted, error = c.danger, surfaceContainerHigh = Color(0xFF16241F))
        else lightColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = Color.White, onSurface = c.text, onBackground = c.text, onSurfaceVariant = c.muted, error = c.danger)
    CompositionLocalProvider(LocalCipher provides c) { MaterialTheme(colorScheme = scheme, content = content) }
}
