package io.cipherion.app.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Эффекты отправки (server/message-effects.js): название, подпись и символы для вспышки. */
val MessageEffects = listOf(
    Triple("confetti", "Конфетти", listOf("🎉", "🎊", "✨")),
    Triple("hearts", "Сердечки", listOf("❤️", "💖", "💕")),
    Triple("fire", "Огонь", listOf("🔥", "💥", "✨")),
    Triple("fireworks", "Салют", listOf("🎆", "🎇", "✨")),
)

/** Стикеры с эффектом по нажатию, как sticker-effects.js на сайте. */
fun stickerEffect(id: String?): String? = when (id) {
    "v2-cats-1", "v2-robots-1" -> "♥"
    "v2-cats-10", "v2-robots-8", "v2-dev-7" -> "✦"
    else -> null
}

/** Что показать поверх экрана: символы и цвета; null — ничего. Ставится из ленты, гаснет само. */
internal var effectBurst by mutableStateOf<Pair<List<String>, Long>?>(null)
private var lastBurst = 0L

fun playEffect(symbols: List<String>) {
    val now = System.currentTimeMillis()
    if (now - lastBurst < 2000) return
    lastBurst = now; effectBurst = symbols to now
}

/** Сообщения с эффектом, уже показанные на этом телефоне: эффект виден один раз. */
internal val shownEffects = mutableSetOf<String>()

/**
 * Облегчённая вспышка: символы стоят на местах (без физики и частиц), лишь один раз гаснут за секунду.
 * Так эффект заметен, но не нагружает слабые телефоны.
 */
@Composable
fun EffectOverlay() {
    val burst = effectBurst ?: return
    val fade = remember(burst.second) { Animatable(1f) }
    LaunchedEffect(burst.second) { kotlinx.coroutines.delay(500); fade.animateTo(0f, tween(900)); effectBurst = null }
    val colors = listOf(Color(0xFF8CE7BF), Color(0xFFFF91B1), Color(0xFFC6B2FF))
    BoxWithConstraints(Modifier.fillMaxSize().alpha(fade.value)) {
        val rnd = java.util.Random(burst.second)
        repeat(22) { i ->
            val x = maxWidth * rnd.nextFloat() * 0.9f
            val y = maxHeight * (0.1f + rnd.nextFloat() * 0.75f)
            val s = burst.first[i % burst.first.size]
            Box(Modifier.offset(x, y).rotate(i * 35f)) {
                Text(s, fontSize = (22 + rnd.nextInt(18)).sp, color = colors[i % 3])
            }
        }
    }
}
