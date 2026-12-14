package io.cipherion.app.ui

import android.widget.VideoView
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import io.cipherion.app.CipherionApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import org.json.JSONObject
import java.io.File

// Расширенный профиль как на сайте: profile-studio.js (profileBackground, profileVisual), profiles.js (heroPattern),
// september.css (рамки, profile-motion, свечение) и profile-hero.css (tgp-ring / tgp-drift, адаптивные эмодзи).

internal fun profileHex(s: String?, fallback: Color = Color(0xFF83D9B5)) =
    runCatching { Color(android.graphics.Color.parseColor(s?.takeIf { it.isNotBlank() } ?: return@runCatching fallback)) }.getOrDefault(fallback)

private val Adaptive = Regex("^:ae\\[([a-zA-Z0-9-]+)]$")
private val Custom = Regex("^:ce\\[([a-zA-Z0-9-]+)]$")
private fun stickerPoster(id: String) = CipherionApp.repo.api.origin + "/api/stickers/" + java.net.URLEncoder.encode(id, "UTF-8") + "/file?poster=1"

/**
 * Адаптивный эмодзи: силуэт стикера окрашивается в цвет акцента профиля (маска по яркости поверх полупрозрачной
 * заливки — как .adaptive-emoji::before/::after).
 */
@Composable
fun AdaptiveEmoji(id: String, size: Dp, tint: Color, modifier: Modifier = Modifier) {
    val filter = remember(tint) {
        ColorFilter.colorMatrix(ColorMatrix(floatArrayOf(
            0f, 0f, 0f, 0f, tint.red * 255,
            0f, 0f, 0f, 0f, tint.green * 255,
            0f, 0f, 0f, 0f, tint.blue * 255,
            .1063f, .3576f, .0361f, .5f, 0f,
        )))
    }
    coil.compose.AsyncImage(stickerPoster(id), null, imageLoader = CipherionApp.images, colorFilter = filter, contentScale = ContentScale.Fit, modifier = modifier.size(size))
}

/** Элемент узора или значок: обычный эмодзи, кастомный эмодзи :ce[id] или адаптивный :ae[id] (renderToken). */
@Composable
fun ProfileToken(token: String, fontSize: Float, accent: Color, modifier: Modifier = Modifier, color: Color = Color.White, mix: Float = .25f) {
    val ae = Adaptive.find(token)?.groupValues?.get(1)
    val ce = Custom.find(token)?.groupValues?.get(1)
    when {
        ae != null -> AdaptiveEmoji(ae, (fontSize * 1.2f).dp, lerp(accent, Color.White, mix), modifier)
        ce != null -> coil.compose.AsyncImage(stickerPoster(ce), null, imageLoader = CipherionApp.images, modifier = modifier.size((fontSize * 1.2f).dp))
        else -> Text(token, fontSize = fontSize.sp, color = color, lineHeight = fontSize.sp, modifier = modifier)
    }
}

private fun motionMode(p: JSONObject) = p.optString("motion", "off").ifBlank { "off" }

/**
 * Фон профиля: мягкое свечение акцента сверху (radial-gradient 90% 45% at 50% 12%) над трёхцветным градиентом.
 * С «Движением фона» градиент вдвое выше экрана и медленно плывёт туда-обратно (profile-flow, 20 с; «Медленно» — 32 с).
 */
fun Modifier.profileBackground(p: JSONObject): Modifier = composed {
    val colors = ProfileColors[p.optString("background")] ?: ProfileColors.getValue("Emerald")
    val accent = profileHex(p.optString("accent"))
    val mode = motionMode(p)
    val moving = mode != "off" && motionOn()
    val t = if (moving) rememberInfiniteTransition(label = "flow").animateFloat(0f, 1f,
        infiniteRepeatable(tween(if (mode == "slow") 32_000 else 20_000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "flow").value else 0f
    drawBehind {
        val w = size.width; val h = size.height
        val span = if (moving) h * 1.8f else h
        val off = -(span - h) * t
        drawRect(Brush.verticalGradient(0f to colors[0], .48f to colors[1], 1f to colors[2], startY = off, endY = off + span))
        val rx = w * .9f; val ry = h.coerceAtMost(w * 2.2f) * .45f
        val center = Offset(w / 2, h.coerceAtMost(w * 2.2f) * .12f)
        withTransform({ scale(1f, ry / rx, center) }) {
            drawRect(Brush.radialGradient(0f to accent.copy(alpha = .3f), .7f to Color.Transparent, center = center, radius = rx), topLeft = Offset(0f, center.y - rx), size = Size(w, rx * 2))
        }
    }
}

/** Свечение по краю (box-shadow: inset 0 0 40px·glow accent). */
fun Modifier.profileGlow(p: JSONObject, corner: Dp): Modifier {
    val glow = p.optDouble("glow", .2).toFloat().coerceIn(0f, 1f)
    if (glow <= 0f) return this
    val accent = profileHex(p.optString("accent"))
    return drawWithContent {
        drawContent()
        val blur = 40.dp.toPx() * glow
        val steps = 12
        val r = corner.toPx()
        for (k in 0 until steps) {
            val inset = blur * k / steps
            val a = .55f * (1f - k.toFloat() / steps).let { it * it }
            drawRoundRect(accent.copy(alpha = a / steps * 3f), Offset(inset, inset), Size(size.width - inset * 2, size.height - inset * 2),
                CornerRadius((r - inset).coerceAtLeast(0f)), style = Stroke(blur / steps + 1f))
        }
    }
}

/** Рамка аватара (.frame-* .avatar в september.css). Хэллоуин-рамки на сайте без стиля — здесь в цветах сезона. */
fun Modifier.avatarFrame(frame: String, accent: Color): Modifier = drawBehind {
    val r = size.minDimension / 2; val c = center
    fun ring(color: Color, width: Dp, dashed: Boolean = false) {
        val w = width.toPx()
        drawCircle(color, r + w / 2, c, style = Stroke(w, pathEffect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(w * 2.2f, w * 1.4f)) else null))
    }
    fun halo(color: Color, spread: Dp) = drawCircle(Brush.radialGradient(0f to color.copy(alpha = .55f), 1f to Color.Transparent, center = c, radius = r + spread.toPx()), r + spread.toPx(), c)
    when (frame) {
        "Glass" -> { drawCircle(Color(0x15FFFFFF), r + 8.dp.toPx(), c); ring(Color(0x80D1F9E9), 4.dp) }
        "Emerald", "Neon" -> { halo(accent, 24.dp); ring(accent, 3.dp) }
        "Crystal", "Aurora" -> ring(Color(0xFFB9C8FF), 4.dp)
        "Minimal" -> ring(Color(0xA0FFFFFF), 2.dp)
        "Energy", "Seasonal" -> ring(accent, 4.dp, dashed = true)
        "Pumpkin" -> { halo(Color(0xFFFF8A2B), 18.dp); ring(Color(0xFFFF8A2B), 4.dp) }
        "Slime" -> { halo(Color(0xFF7CFF4F), 18.dp); ring(Color(0xFF7CFF4F), 4.dp, dashed = true) }
        "Ghost" -> { drawCircle(Color(0x22FFFFFF), r + 8.dp.toPx(), c); ring(Color(0xCCFFFFFF), 3.dp) }
        "Witch" -> { halo(Color(0xFF9A5CFF), 18.dp); ring(Color(0xFF9A5CFF), 4.dp) }
    }
}

/** Медленное покачивание элемента узора: tgp-float (6 с, 6 dp) у крупных и tgp-drift (9 с, 8 dp) у мелких. */
private fun Modifier.float(periodMs: Int, distance: Dp, delayMs: Int, on: Boolean): Modifier = if (!on) this else composed {
    val y by rememberInfiniteTransition(label = "float").animateFloat(0f, 1f,
        infiniteRepeatable(tween(periodMs, delayMillis = 0, easing = FastOutSlowInEasing), RepeatMode.Reverse, initialStartOffset = androidx.compose.animation.core.StartOffset(delayMs)), label = "y")
    graphicsLayer { translationY = -distance.toPx() * y }
}

/** pattern-motion в превью студии: элементы плавно смещаются на 8 dp и обратно (tgp-drift, 7 с). */
fun Modifier.patternDrift(on: Boolean, i: Int): Modifier = float(7000, 8.dp, i * 230, on)

private val HeroRing = listOf(22 to 17, 78 to 15, 11 to 40, 89 to 38, 25 to 60, 75 to 59)
private val HeroField = listOf(6 to 6, 30 to 4, 50 to 3, 70 to 5, 94 to 7, 4 to 24, 38 to 22, 62 to 23, 96 to 25, 17 to 32, 83 to 30, 3 to 52, 97 to 50, 12 to 70, 40 to 71,
    60 to 70, 88 to 72, 5 to 88, 27 to 84, 50 to 90, 73 to 86, 95 to 92, 35 to 40, 65 to 41)

internal fun patternTokens(p: JSONObject) = p.optJSONArray("patternEmoji")?.let { a -> (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() } }.orEmpty()

/** Узор шапки профиля (heroPattern): бледный слой по всей шапке и шесть крупных элементов вокруг аватара. */
@Composable
fun HeroPattern(p: JSONObject, modifier: Modifier = Modifier) {
    val list = patternTokens(p)
    if (list.isEmpty()) return
    val accent = profileHex(p.optString("accent"))
    val size = p.optDouble("patternSize", 30.0).toFloat().coerceIn(14f, 80f)
    val faint = (p.optDouble("patternOpacity", .2).toFloat() + .12f).coerceIn(.14f, .6f)
    val on = motionOn()
    val drift = p.optBoolean("patternMotion") && on
    val blur = p.optDouble("patternBlur", 0.0).toFloat().coerceIn(0f, 8f)
    BoxWithConstraints(modifier.then(if (blur > 0) Modifier.blur(blur.dp) else Modifier)) {
        HeroField.forEachIndexed { i, (x, y) ->
            val fs = size * .62f
            Box(Modifier.offset(maxWidth * (x / 100f) - (fs * .6f).dp, maxHeight * (y / 100f) - (fs * .6f).dp).float(9000, 8.dp, i * 180, drift)
                .graphicsLayer { alpha = faint }.rotate(if (p.optBoolean("patternRotation")) ((i * 47 % 60) - 30).toFloat() else 0f)) {
                ProfileToken(list[(i + 1) % list.size], fs, accent)
            }
        }
        HeroRing.forEachIndexed { i, (x, y) ->
            val fs = size * 1.05f
            Box(Modifier.offset(maxWidth * (x / 100f) - (fs * .6f).dp, maxHeight * (y / 100f) - (fs * .6f).dp).float(6000, 6.dp, i * 370, on)) {
                ProfileToken(list[i % list.size], fs, accent, mix = .65f)
            }
        }
    }
}

/** Видео-аватар: файл скачивается в кэш (запрос с cookie сессии) и крутится без звука по кругу. */
@Composable
fun VideoAvatar(media: String, size: Dp, fallback: @Composable () -> Unit) {
    val context = LocalContext.current
    var file by remember(media) { mutableStateOf<File?>(null) }
    LaunchedEffect(media) {
        file = withContext(Dispatchers.IO) {
            runCatching {
                val target = File(context.cacheDir, "va-" + media.hashCode().toUInt().toString(16) + ".mp4")
                if (!target.exists() || target.length() == 0L) {
                    val api = CipherionApp.repo.api
                    api.client.newCall(Request.Builder().url(api.mediaUrl(media, preview = false)).build()).execute().use { res ->
                        if (!res.isSuccessful) error("video"); val tmp = File(target.path + ".part"); tmp.outputStream().use { o -> res.body!!.byteStream().copyTo(o) }; tmp.renameTo(target)
                    }
                }
                target
            }.getOrNull()
        }
    }
    val f = file
    if (f == null) { fallback(); return }
    AndroidView({ ctx -> VideoView(ctx).apply {
        setVideoPath(f.path)
        setOnPreparedListener { mp -> mp.isLooping = true; mp.setVolume(0f, 0f); start() }
    } }, Modifier.size(size).clip(CircleShape))
}

/**
 * Шапка расширенного профиля собеседника (extendedProfile в profiles.js): обложка, узор, аватар с рамкой,
 * имя с градиентом и значком, «был в сети» и статус в пилюле.
 */
@Composable
fun ProfileHero(d: JSONObject, title: String, avatar: String?, sub: String, online: Boolean, onAvatar: () -> Unit = {}) {
    val p = d.optJSONObject("profile") ?: JSONObject()
    val accent = profileHex(p.optString("accent"))
    val cover = p.optString("backgroundImage").ifBlank { p.optString("cover") }.takeIf { it.isNotBlank() && it != "null" }
    val vip = d.optBoolean("vip")
    val badge = p.optString("badge").ifBlank { d.optString("vipBadge") }.ifBlank { if (vip) "✦" else "" }
    val expired = p.optLong("statusExpires") in 1 until System.currentTimeMillis()
    val status = if (expired) "" else p.optString("status")
    val shape = RoundedCornerShape(28.dp)
    Box(Modifier.padding(horizontal = 12.dp).fillMaxWidth().clip(shape).profileBackground(p).profileGlow(p, 28.dp)) {
        cover?.let {
            coil.compose.AsyncImage(CipherionApp.repo.api.mediaUrl(it), null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
            Box(Modifier.matchParentSize().background(Brush.verticalGradient(.25f to Color.Transparent, .55f to Color(0x59050A19), 1f to Color(0xC7050A19))))
        }
        HeroPattern(p, Modifier.matchParentSize())
        Column(Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = if (cover != null) 150.dp else 26.dp, bottom = 18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.avatarFrame(p.optString("frame", "None"), accent).clip(CircleShape).clickable(onClick = onAvatar)) {
                val video = p.optString("videoAvatar").takeIf { it.isNotBlank() && it != "null" }
                if (video != null) VideoAvatar(video, 112.dp) { Avatar(title, avatar, 112.dp) } else Avatar(title, avatar, 112.dp)
            }
            Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                val nameColor = profileHex(p.optString("nameColor"), Color.White)
                val shadow = Shadow(Color(0x2E000000), Offset(0f, 2f), 16f)
                Text(title, fontSize = 28.sp, fontWeight = FontWeight.Bold, lineHeight = 32.sp, textAlign = TextAlign.Center,
                    style = if (p.optString("nameStyle") == "gradient") TextStyle(brush = Brush.horizontalGradient(listOf(nameColor, accent)), shadow = shadow) else TextStyle(color = nameColor, shadow = shadow),
                    modifier = Modifier.weight(1f, fill = false))
                if (badge.isNotBlank()) ProfileToken(badge, 24f, accent, color = accent)
            }
            Text(sub, color = if (online) lerp(accent, Color.White, .3f) else Color.White.copy(alpha = .78f), fontSize = 16.sp, modifier = Modifier.padding(top = 4.dp))
            if (status.isNotBlank()) Text(status, color = Color.White, fontSize = 14.sp,
                modifier = Modifier.padding(top = 6.dp).clip(RoundedCornerShape(50)).background(Color.White.copy(alpha = .14f)).padding(horizontal = 12.dp, vertical = 3.dp))
        }
    }
}

/** Есть ли у профиля оформление, ради которого стоит показывать расширенную шапку. */
fun hasProfileLook(d: JSONObject?): Boolean {
    val p = d?.optJSONObject("profile") ?: return false
    return d.optBoolean("vip") || p.optString("background").isNotBlank() || patternTokens(p).isNotEmpty() || p.optString("cover").isNotBlank()
}
