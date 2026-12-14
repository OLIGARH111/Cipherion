package io.cipherion.app.ui

import androidx.compose.material.icons.filled.Verified
import dev.chrisbanes.haze.hazeChild

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.padding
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

fun initials(name: String): String {
    val words = name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
    fun first(w: String?) = w?.let { String(Character.toChars(it.codePointAt(0))) } ?: ""
    return ((first(words.getOrNull(0)).ifEmpty { "?" }) + if (words.size > 1) first(words[1]) else "").uppercase()
}

/** Аватар как .avatar веб-версии: градиент 140° по тону имени, инициалы 650, верхний блик. */
@Composable
fun Avatar(name: String, media: String?, size: Dp = 52.dp, saved: Boolean = false) {
    val (a, b) = AvatarTones[tone(name)]
    Box(
        Modifier.size(size).clip(CircleShape).background(Brush.linearGradient(listOf(a, b), start = Offset(0f, 0f), end = Offset(Float.POSITIVE_INFINITY, Float.POSITIVE_INFINITY)))
            .drawWithContent { drawContent(); drawLine(Color.White.copy(alpha = .18f), Offset(size.toPx() * .2f, .5f), Offset(size.toPx() * .8f, .5f), 1.dp.toPx()) },
        contentAlignment = Alignment.Center,
    ) {
        if (saved) Text("🔖", fontSize = (size.value * 0.42f).sp)
        else Text(initials(name), color = Color.White, fontWeight = FontWeight(650), fontSize = (size.value * 0.36f).sp,
            style = TextStyle(shadow = Shadow(Color(0x2E000000), Offset(0f, 1f), 1f)))
        if (media != null && !saved) AsyncImage(
            model = CipherionApp.repo.api.mediaUrl(media), contentDescription = null,
            imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.size(size).clip(CircleShape),
        )
    }
}

/** Стеклянный «остров» (liquid-glass.css): полупрозрачный фон, обводка-волосок, мягкая тень. */
fun Modifier.glass(shape: Shape, c: CipherColors, shadow: Boolean = true): Modifier =
    (if (shadow) this.shadow(14.dp, shape, ambientColor = Color(0x52000000), spotColor = Color(0x52000000)) else this)
        .clip(shape).background(c.glass).border(1.dp, c.hairline, shape)
        .drawWithContent { drawContent(); drawLine(Color.White.copy(alpha = .04f), Offset(size.height / 2, 1f), Offset(size.width - size.height / 2, 1f), 1.dp.toPx()) }

/** Источник размытия для прозрачного стекла: экран чата кладёт сюда ленту и обои. */
val LocalHaze = androidx.compose.runtime.staticCompositionLocalOf<dev.chrisbanes.haze.HazeState?> { null }

/**
 * Прозрачное стекло (как .composer-field и .pill-head на сайте: backdrop-filter: blur(20px) saturate(150%)):
 * то, что прокручивается под шапкой и полем ввода, видно размытым. Без источника размытия — обычный [glass].
 * До Android 12 размытия нет — тогда заливка плотнее, чтобы текст читался.
 */
@Composable
fun Modifier.clearGlass(shape: Shape, c: CipherColors, shadow: Boolean = true): Modifier {
    val haze = LocalHaze.current ?: return glass(shape, c, shadow)
    val blur = android.os.Build.VERSION.SDK_INT >= 31
    val tint = c.glass.copy(alpha = if (blur) (if (c.light) .62f else .58f) else .9f)
    return (if (shadow) this.shadow(10.dp, shape, ambientColor = Color(0x40000000), spotColor = Color(0x40000000)) else this)
        .clip(shape)
        .hazeChild(haze, style = dev.chrisbanes.haze.HazeStyle(backgroundColor = c.bg, tints = listOf(dev.chrisbanes.haze.HazeTint(tint)), blurRadius = 20.dp, noiseFactor = 0f, fallbackTint = dev.chrisbanes.haze.HazeTint(c.glass.copy(alpha = .9f))))
        .border(1.dp, c.hairline, shape)
        .drawWithContent { drawContent(); drawLine(Color.White.copy(alpha = if (c.light) .5f else .18f), Offset(size.height / 2, 1f), Offset(size.width - size.height / 2, 1f), 1.dp.toPx()) }
}

/** Фон приложения: #0b1716 и два радиальных свечения, как .ambient на сайте. */
fun Modifier.ambient(c: CipherColors): Modifier = this.background(c.bg).drawBehind {
    val far1 = kotlin.math.hypot(size.width * .88f, size.height)
    drawRect(Brush.radialGradient(listOf(c.ambient, Color.Transparent), center = Offset(size.width * .12f, 0f), radius = far1 * .55f))
    val far2 = kotlin.math.hypot(size.width * .95f, size.height * .85f)
    drawRect(Brush.radialGradient(listOf(c.ambient, Color.Transparent), center = Offset(size.width * .95f, size.height * .85f), radius = far2 * .45f))
    // Небо ярких тем: неподвижные пятна цвета (на сайте --theme-sky).
    for ((at, color) in c.sky) drawRect(Brush.radialGradient(listOf(color, Color.Transparent), center = Offset(size.width * at.x, size.height * at.y), radius = far1 * .6f))
}

/** Пузырь сообщения: скругление 20, у последнего в группе — острый угол с «хвостиком» наружу. */
class BubbleShape(private val radius: Dp, private val tail: Int) : Shape {
    // tail: 0 — нет, -1 — слева снизу (входящее), 1 — справа снизу (исходящее)
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val r = with(density) { radius.toPx() }
        val t = with(density) { 7.dp.toPx() }
        val rr = RoundRect(0f, 0f, size.width, size.height,
            topLeftCornerRadius = CornerRadius(r), topRightCornerRadius = CornerRadius(r),
            bottomRightCornerRadius = CornerRadius(if (tail == 1) 0f else r), bottomLeftCornerRadius = CornerRadius(if (tail == -1) 0f else r))
        val path = Path().apply { addRoundRect(rr) }
        if (tail != 0) {
            val h = size.height
            val tp = Path().apply {
                if (tail == -1) { moveTo(0f, h - t * 1.6f); quadraticTo(0f, h - t * .2f, -t, h); lineTo(0f, h); close() }
                else { moveTo(size.width, h - t * 1.6f); quadraticTo(size.width, h - t * .2f, size.width + t, h); lineTo(size.width, h); close() }
            }
            return Outline.Generic(Path.combine(PathOperation.Union, path, tp))
        }
        return Outline.Generic(path)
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

/** Текст ошибки для человека: сетевые сбои без технических подробностей. */
fun humanError(t: Throwable): String = when (t) {
    is io.cipherion.app.data.ApiException -> t.message ?: "Ошибка сервера"
    is java.io.IOException -> "Нет соединения с сервером"
    else -> t.message ?: "Что-то пошло не так"
}

/**
 * Галочка и VIP рядом с именем, как .verified-badge и .vip-badge на сайте:
 * синяя печать для подтверждённых, золотое «VIP» (или выбранный эмодзи) для VIP.
 */
@Composable
fun NameBadges(verified: Boolean, vipBadge: String?, size: androidx.compose.ui.unit.TextUnit = 14.sp) {
    val c = LocalCipher.current
    val d = with(androidx.compose.ui.platform.LocalDensity.current) { size.toDp() }
    if (verified) androidx.compose.material3.Icon(androidx.compose.material.icons.Icons.Filled.Verified, "Подтверждён", tint = Color(0xFF3B9CF6),
        modifier = Modifier.padding(start = 4.dp).size(d + 1.dp))
    if (vipBadge != null) {
        // Свои стикеры-значки (:ce[…]) в приложении показываем словом VIP.
        val text = if (vipBadge == "✦" || vipBadge.startsWith(":")) "VIP" else vipBadge
        androidx.compose.material3.Text(text, color = if (c.light) Color(0xFFA87A10) else Color(0xFFE8C46A),
            fontSize = if (text == "VIP") size * .82f else size, fontWeight = FontWeight(750), maxLines = 1,
            modifier = Modifier.padding(start = 4.dp))
    }
}
