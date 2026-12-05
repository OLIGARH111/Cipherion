package io.cipherion.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/** Цвета Cipherion: тёмно-зелёная гамма веб-версии (public/theme.css). */
@Immutable
data class CipherColors(
    val bg: Color, val surface: Color, val surfaceHigh: Color, val text: Color, val muted: Color, val accent: Color, val onAccent: Color,
    val bubbleIn: Color, val bubbleOut: Color, val onBubbleOut: Color, val divider: Color, val danger: Color, val chatBg: Color,
)

val DarkCipher = CipherColors(
    bg = Color(0xFF0B1716), surface = Color(0xFF12211F), surfaceHigh = Color(0xFF1A2E2B), text = Color(0xFFE0ECE7), muted = Color(0xFF839B93),
    accent = Color(0xFF5FD6A4), onAccent = Color(0xFF04140E), bubbleIn = Color(0xFF172A27), bubbleOut = Color(0xFF1F5A45), onBubbleOut = Color(0xFFE8F6EF),
    divider = Color(0x1FFFFFFF), danger = Color(0xFFFF6B6B), chatBg = Color(0xFF081211),
)
val LightCipher = CipherColors(
    bg = Color(0xFFF3F8F5), surface = Color(0xFFFFFFFF), surfaceHigh = Color(0xFFE9F2EE), text = Color(0xFF10201C), muted = Color(0xFF6B8079),
    accent = Color(0xFF1F8F62), onAccent = Color.White, bubbleIn = Color.White, bubbleOut = Color(0xFFD6F5E6), onBubbleOut = Color(0xFF0D2A1F),
    divider = Color(0x14000000), danger = Color(0xFFD93B3B), chatBg = Color(0xFFDDEBE4),
)

val LocalCipher = staticCompositionLocalOf { DarkCipher }

@Composable
fun CipherionTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val c = if (dark) DarkCipher else LightCipher
    val scheme = if (dark) darkColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = c.surface, onSurface = c.text, onBackground = c.text, surfaceVariant = c.surfaceHigh, onSurfaceVariant = c.muted, error = c.danger)
        else lightColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = c.surface, onSurface = c.text, onBackground = c.text, surfaceVariant = c.surfaceHigh, onSurfaceVariant = c.muted, error = c.danger)
    androidx.compose.runtime.CompositionLocalProvider(LocalCipher provides c) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}
