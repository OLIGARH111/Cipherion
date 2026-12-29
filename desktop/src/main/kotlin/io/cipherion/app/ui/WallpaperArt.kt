package io.cipherion.app.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** Узор обоев: тот же рисунок, что wallpaperSVG() в public/wallpapers.js (мотив, 4 цвета, зерно). */
data class WallpaperSpec(val motif: String, val colors: List<String>, val seed: Long)

private class PresetSpec(val id: String, val motif: String, val colors: List<String>, val seed: Long)
private val PresetSpecs = listOf(
    PresetSpec("aurora", "aurora", listOf("#06141b", "#0b2e33", "#2de1a4", "#7b5cff"), 7), PresetSpec("emerald", "waves", listOf("#04201a", "#0b3d30", "#1fb57d", "#9bf0c8"), 3),
    PresetSpec("sunset", "dunes", listOf("#2b1055", "#7597de", "#ff7e5f", "#feb47b"), 11), PresetSpec("cosmos", "stars", listOf("#05060f", "#151a3a", "#6a5cff", "#ff6ec7"), 21),
    PresetSpec("peach", "mesh", listOf("#fff1e0", "#ffd1b3", "#ffb3c6", "#c3b5ff"), 5), PresetSpec("lagoon", "mesh", listOf("#002f38", "#07575b", "#3fb6b2", "#c4dfe6"), 14),
    PresetSpec("city", "bokeh", listOf("#0d0a1a", "#1d1438", "#ffb347", "#ff5e8a"), 9), PresetSpec("crystal", "poly", listOf("#0f2027", "#203a43", "#2c5364", "#7fd8ff"), 4),
    PresetSpec("lavender", "flow", listOf("#f6f0ff", "#e3d6ff", "#a88bff", "#ff9fd6"), 12), PresetSpec("desert", "dunes", listOf("#ffe8c7", "#ffd29c", "#e08a5a", "#fff4d6"), 2),
    PresetSpec("neon", "flow", listOf("#07040f", "#1a0b2e", "#00e5ff", "#ff2bd6"), 8), PresetSpec("mint", "bokeh", listOf("#effff8", "#cdf5e5", "#5fd4a8", "#2a9d8f"), 6),
)
private val Motifs = setOf("aurora", "waves", "dunes", "stars", "mesh", "bokeh", "poly", "flow")

fun wallpaperSpec(value: Any?): WallpaperSpec? {
    val o = value as? JSONObject ?: return null
    return when (o.optString("kind")) {
        "preset" -> PresetSpecs.firstOrNull { it.id == o.optString("id") }?.let { WallpaperSpec(it.motif, it.colors, it.seed) }
        "ai" -> o.optJSONArray("colors")?.let { a -> WallpaperSpec(o.optString("motif"), (0 until a.length()).map { a.optString(it) }, o.optLong("seed")) }
        else -> null
    }
}

// mulberry32, как random() на сайте.
private class Rnd(seed: Long) {
    private var a: Int = (seed and 0xffffffffL).toInt().let { if (it == 0) 1 else it }
    fun next(): Double {
        a += 0x6D2B79F5
        var t = (a xor (a ushr 15)) * (1 or a)
        t = (t + ((t xor (t ushr 7)) * (61 or t))) xor t
        return ((t xor (t ushr 14)).toLong() and 0xffffffffL) / 4294967296.0
    }
}

private fun rgb(hex: String) = intArrayOf(hex.substring(1, 3).toInt(16), hex.substring(3, 5).toInt(16), hex.substring(5, 7).toInt(16))
private fun mix(a: String, b: String, t: Double): String {
    val x = rgb(a); val y = rgb(b)
    return "#" + (0..2).joinToString("") { i -> Math.round(x[i] + (y[i] - x[i]) * t).toInt().coerceIn(0, 255).toString(16).padStart(2, '0') }
}
private fun col(hex: String, alpha: Double = 1.0): Int { val c = rgb(hex); return android.graphics.Color.argb((alpha * 255).roundToInt().coerceIn(0, 255), c[0], c[1], c[2]) }

private const val W = 1200f
private const val H = 1600f

private fun fill(shader: Shader? = null, color: Int = 0, opacity: Double = 1.0) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    if (shader != null) this.shader = shader else this.color = color
    if (opacity < 1.0) alpha = (alpha * opacity).roundToInt()
}
private fun vertical(a: String, b: String, y0: Float = 0f, y1: Float = H) = LinearGradient(0f, y0, 0f, y1, col(a), col(b), Shader.TileMode.CLAMP)
private fun glow(color: String, opacity: Double) = RadialGradient(0f, 0f, 1f, col(color, opacity), col(color, 0.0), Shader.TileMode.CLAMP)

/** Круг или эллипс с радиальной заливкой «по рамке» (radialGradient в SVG). */
private fun Canvas.glowEllipse(cx: Float, cy: Float, rx: Float, ry: Float, color: String, op: Double, opacity: Double = 1.0) {
    save(); translate(cx, cy); scale(rx, ry); drawCircle(0f, 0f, 1f, fill(glow(color, op), opacity = opacity)); restore()
}

fun renderWallpaper(spec: WallpaperSpec, width: Int): Bitmap {
    val height = (width * H / W).toInt()
    val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val cv = Canvas(bmp); cv.scale(width / W, height / H)
    val c = spec.colors.filter { Regex("^#[0-9a-fA-F]{6}$").matches(it) }.map { it.lowercase() }.toMutableList()
    while (c.size < 4) c += if (c.isNotEmpty()) mix(c.last(), "#ffffff", .25) else "#0b1716"
    val r = Rnd(spec.seed); fun r() = r.next()
    val f = { d: Double -> (Math.round(d * 10) / 10.0).toFloat() }
    fun bg() = cv.drawRect(0f, 0f, W, H, fill(vertical(c[0], c[1])))
    when (if (spec.motif in Motifs) spec.motif else "mesh") {
        "aurora" -> {
            bg()
            val g = listOf(c[2] to .75, c[3] to .7, mix(c[2], c[3], .5) to .55)
            repeat(5) { i ->
                val (gc, op) = g[i % 3]
                val cx = f(r() * W); val cy = f(H * .12 + r() * H * .45); val rx = f(W * (.35 + r() * .4)); val ry = f(H * (.08 + r() * .12)); val rot = f(-30 + r() * 60)
                cv.save(); cv.rotate(rot, W / 2, H / 3); cv.glowEllipse(cx, cy, rx, ry, gc, op); cv.restore()
            }
            repeat(90) { val x = f(r() * W); val y = f(r() * H * .7); val rad = f(.6 + r() * 1.6); val o = r(); cv.drawCircle(x, y, rad, fill(color = col("#ffffff"), opacity = f(.15 + o * .6).toDouble())) }
        }
        "waves" -> {
            bg()
            repeat(7) { i ->
                val amp = 30 + r() * 60; val y = H * (.3 + i * .1)
                val phase = r() * 6.28; val len = W / (1 + r() * 1.5)
                val p = Path().apply { moveTo(0f, H); lineTo(0f, f(y)); var x = 0.0
                    while (x <= W) { lineTo(x.toFloat(), f(y + sin(x / len * 6.28 + phase) * amp + sin(x / len * 2.1 + phase * 2) * amp * .35)); x += 40 }
                    lineTo(W, H); close() }
                cv.drawPath(p, fill(color = col(mix(c[2], c[3], i / 6.0)), opacity = f(.18 + i * .08).toDouble()))
            }
        }
        "dunes" -> {
            val sx = W * (.25 + r() * .5); val sy = H * (.3 + r() * .1)
            bg()
            cv.glowEllipse(f(sx), f(sy), W * .55f, W * .55f, c[3], .35)
            cv.glowEllipse(f(sx), f(sy), W * .13f, W * .13f, c[3], .95)
            repeat(6) { i ->
                val y = H * (.48 + i * .09); val amp = 40 + r() * 70; val ph = r() * W
                val p = Path().apply { moveTo(0f, H); lineTo(0f, f(y)); var x = 0.0
                    while (x <= W + 200) { val qy = f(y - amp + (if ((x + ph) % 600 < 300) amp * 2 else 0.0)); quadTo(f(x + 150), qy, (x + 300).toFloat(), f(y + r() * 30)); x += 300 }
                    lineTo(W, H); close() }
                cv.drawPath(p, fill(color = col(mix(c[2], c[0], i / 7.0)), opacity = f(.55 + i * .08).toDouble()))
            }
        }
        "stars" -> {
            cv.save(); cv.translate(W * .5f, H * .4f); cv.scale(W, H)
            cv.drawRect(-.5f, -.4f, .5f, .6f, fill(RadialGradient(0f, 0f, .8f, col(c[1]), col(c[0]), Shader.TileMode.CLAMP))); cv.restore()
            repeat(4) { i -> val cx = f(r() * W); val cy = f(r() * H); val rx = f(W * (.3 + r() * .4)); val ry = f(W * (.2 + r() * .3))
                if (i % 2 == 1) cv.glowEllipse(cx, cy, rx, ry, c[3], .35) else cv.glowEllipse(cx, cy, rx, ry, c[2], .45) }
            repeat(240) { val x = f(r() * W); val y = f(r() * H); val a = r(); val b = r(); val o = r(); cv.drawCircle(x, y, f(.5 + a * b * 2.4), fill(color = col("#ffffff"), opacity = f(.25 + o * .75).toDouble())) }
            repeat(7) { val x = f(r() * W); val y = f(r() * H); val rad = f(10 + r() * 16); cv.glowEllipse(x, y, rad, rad, "#ffffff", .9) }
        }
        "mesh" -> {
            cv.drawRect(0f, 0f, W, H, fill(color = col(c[0])))
            repeat(7) { i -> val x = f(r() * W); val y = f(r() * H); val rad = f(W * (.45 + r() * .4)); cv.glowEllipse(x, y, rad, rad, c[1 + i % 3], .95) }
        }
        "bokeh" -> {
            bg()
            repeat(46) { val a = r(); val b = r(); val rad = 14 + a * b * 150; val x = f(r() * W); val y = f(r() * H); val pick = r() < .5; val o = r()
                cv.glowEllipse(x, y, f(rad), f(rad), if (pick) c[2] else c[3], .6, f(.35 + o * .6).toDouble()) }
        }
        "poly" -> {
            val cols = 7; val rows = 10
            val pts = ArrayList<DoubleArray>()
            for (y in 0..rows) for (x in 0..cols) {
                val ex = x == 0 || x == cols; val ey = y == 0 || y == rows
                val px = x * W / cols + (if (ex) 0.0 else (r() - .5) * W / cols * .8)
                val py = y * H / rows + (if (ey) 0.0 else (r() - .5) * H / rows * .8)
                pts += doubleArrayOf(px, py)
            }
            fun at(x: Int, y: Int) = pts[y * (cols + 1) + x]
            val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1f }
            fun tri(a: DoubleArray, b: DoubleArray, d: DoubleArray) {
                val cx = (a[0] + b[0] + d[0]) / 3 / W; val cy = (a[1] + b[1] + d[1]) / 3 / H
                val t = min(1.0, max(0.0, (cx + cy) / 2 + (r() - .5) * .18))
                val color = if (t < .5) mix(c[1], c[2], t * 2) else mix(c[2], c[3], (t - .5) * 2)
                val p = Path().apply { moveTo(f(a[0]), f(a[1])); lineTo(f(b[0]), f(b[1])); lineTo(f(d[0]), f(d[1])); close() }
                cv.drawPath(p, fill(color = col(mix(color, c[0], r() * .35))))
                stroke.color = col(mix(color, c[0], .2)); cv.drawPath(p, stroke)
            }
            for (y in 0 until rows) for (x in 0 until cols) {
                val a = at(x, y); val b = at(x + 1, y); val d = at(x, y + 1); val e = at(x + 1, y + 1)
                if (r() < .5) { tri(a, b, e); tri(a, e, d) } else { tri(a, b, d); tri(b, e, d) }
            }
        }
        "flow" -> {
            bg()
            val base = H * (.2 + r() * .3); val amp = H * (.15 + r() * .15); val ph = r() * 6.28
            val line = LinearGradient(-20f, 0f, W, 0f, col(c[2]), col(c[3]), Shader.TileMode.CLAMP)
            repeat(44) { i ->
                val y = base + i * H * .012; val a = amp * (1 - i / 80.0)
                val p = Path().apply { moveTo(-20f, f(y + sin(ph) * a)); var x = 0.0
                    while (x <= W + 40) { lineTo(x.toFloat(), f(y + sin(x / W * 5.2 + ph + i * .06) * a + cos(x / W * 2 + i * .1) * a * .3)); x += 60 } }
                val w = f(1 + r() * 2.2); val o = f(.15 + r() * .5)
                cv.drawPath(p, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = w; shader = line; alpha = (255 * o).roundToInt() })
            }
        }
    }
    return bmp
}

private val artCache = LruCache<String, ImageBitmap>(16)

/** Нарисованные обои (в фоне, с кэшем) — ContentScale.Crop повторяет preserveAspectRatio="xMidYMid slice". */
@Composable
fun WallpaperArt(spec: WallpaperSpec, modifier: Modifier, width: Int = 720) {
    val key = "${spec.motif}|${spec.colors}|${spec.seed}|$width"
    val img by produceState(artCache.get(key), key) {
        if (value == null) value = withContext(Dispatchers.Default) { runCatching { renderWallpaper(spec, width).asImageBitmap() }.getOrNull() }?.also { artCache.put(key, it) }
    }
    img?.let { Image(it, null, contentScale = ContentScale.Crop, modifier = modifier) } ?: Box(modifier)
}
