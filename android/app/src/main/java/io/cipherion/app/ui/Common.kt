package io.cipherion.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import io.cipherion.app.CipherionApp
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private val tones = listOf(
    Color(0xFF3FBF8A) to Color(0xFF1E7D5A), Color(0xFF5AA9E6) to Color(0xFF2B6CB0), Color(0xFFE6A15A) to Color(0xFFB0662B),
    Color(0xFFD96CA8) to Color(0xFF9B3470), Color(0xFF9C7BEA) to Color(0xFF5D3FB0), Color(0xFFE66A6A) to Color(0xFFA83434), Color(0xFF4FC1C9) to Color(0xFF237F87),
)

fun initials(name: String): String = name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.take(2).joinToString("") { it.first().uppercase() }.ifBlank { "?" }

@Composable
fun Avatar(name: String, media: String?, size: Dp = 52.dp, saved: Boolean = false) {
    val (a, b) = tones[(name.hashCode() and 0x7fffffff) % tones.size]
    Box(Modifier.size(size).clip(CircleShape).background(Brush.linearGradient(listOf(a, b))), contentAlignment = Alignment.Center) {
        if (saved) Text("🔖", fontSize = (size.value * 0.42f).sp)
        else Text(initials(name), color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = (size.value * 0.38f).sp)
        if (media != null && !saved) AsyncImage(
            model = CipherionApp.repo.api.mediaUrl(media), contentDescription = null,
            imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.size(size).clip(CircleShape),
        )
    }
}

private val timeFmt = SimpleDateFormat("HH:mm", Locale("ru"))
private val dayFmt = SimpleDateFormat("d MMM", Locale("ru"))
private val yearFmt = SimpleDateFormat("dd.MM.yy", Locale("ru"))
private val weekFmt = SimpleDateFormat("EE", Locale("ru"))

fun time(ms: Long): String = timeFmt.format(Date(ms))

/** Время в списке чатов, как в Telegram: сегодня — часы, на этой неделе — день, раньше — дата. */
fun listTime(ms: Long): String {
    if (ms <= 0) return ""
    val now = Calendar.getInstance(); val t = Calendar.getInstance().apply { timeInMillis = ms }
    return when {
        now.get(Calendar.YEAR) == t.get(Calendar.YEAR) && now.get(Calendar.DAY_OF_YEAR) == t.get(Calendar.DAY_OF_YEAR) -> time(ms)
        System.currentTimeMillis() - ms < 6 * 86_400_000L -> weekFmt.format(Date(ms))
        now.get(Calendar.YEAR) == t.get(Calendar.YEAR) -> dayFmt.format(Date(ms))
        else -> yearFmt.format(Date(ms))
    }
}

fun dayLabel(ms: Long): String {
    val now = Calendar.getInstance(); val t = Calendar.getInstance().apply { timeInMillis = ms }
    val sameYear = now.get(Calendar.YEAR) == t.get(Calendar.YEAR)
    val diff = now.get(Calendar.DAY_OF_YEAR) - t.get(Calendar.DAY_OF_YEAR)
    return when {
        sameYear && diff == 0 -> "Сегодня"
        sameYear && diff == 1 -> "Вчера"
        sameYear -> SimpleDateFormat("d MMMM", Locale("ru")).format(Date(ms))
        else -> SimpleDateFormat("d MMMM yyyy", Locale("ru")).format(Date(ms))
    }
}

fun sameDay(a: Long, b: Long): Boolean {
    val x = Calendar.getInstance().apply { timeInMillis = a }; val y = Calendar.getInstance().apply { timeInMillis = b }
    return x.get(Calendar.YEAR) == y.get(Calendar.YEAR) && x.get(Calendar.DAY_OF_YEAR) == y.get(Calendar.DAY_OF_YEAR)
}

fun lastSeen(online: Boolean, at: Long): String = when {
    online -> "в сети"
    at <= 0 -> "был(а) недавно"
    System.currentTimeMillis() - at < 60_000 -> "был(а) только что"
    System.currentTimeMillis() - at < 3_600_000 -> "был(а) ${(System.currentTimeMillis() - at) / 60_000} мин. назад"
    sameDay(at, System.currentTimeMillis()) -> "был(а) в ${time(at)}"
    else -> "был(а) ${listTime(at)} в ${time(at)}"
}

fun members(n: Int, channel: Boolean): String {
    val word = if (channel) listOf("подписчик", "подписчика", "подписчиков") else listOf("участник", "участника", "участников")
    val m10 = n % 10; val m100 = n % 100
    val w = when { m10 == 1 && m100 != 11 -> word[0]; m10 in 2..4 && m100 !in 12..14 -> word[1]; else -> word[2] }
    return "$n $w"
}
