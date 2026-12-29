// android.graphics поверх Skia (на ней же рисует Compose Desktop): обои, эффекты, сжатие фото, QR.
package android.graphics

import org.jetbrains.skia.BlendMode
import org.jetbrains.skia.EncodedImageFormat
import org.jetbrains.skia.FilterTileMode
import org.jetbrains.skia.Font
import org.jetbrains.skia.FontMgr
import org.jetbrains.skia.FontStyle
import org.jetbrains.skia.GradientStyle
import org.jetbrains.skia.IRect
import org.jetbrains.skia.Image
import org.jetbrains.skia.Matrix33
import org.jetbrains.skia.PaintMode
import org.jetbrains.skia.PaintStrokeCap
import org.jetbrains.skia.SamplingMode
import org.jetbrains.skia.Typeface
import java.io.InputStream
import java.io.OutputStream

object Color {
    const val BLACK = 0xFF000000.toInt(); const val WHITE = 0xFFFFFFFF.toInt(); const val TRANSPARENT = 0
    const val RED = 0xFFFF0000.toInt(); const val GREEN = 0xFF00FF00.toInt(); const val BLUE = 0xFF0000FF.toInt()
    const val GRAY = 0xFF888888.toInt(); const val DKGRAY = 0xFF444444.toInt(); const val LTGRAY = 0xFFCCCCCC.toInt(); const val YELLOW = 0xFFFFFF00.toInt()
    fun argb(a: Int, r: Int, g: Int, b: Int) = (a and 255 shl 24) or (r and 255 shl 16) or (g and 255 shl 8) or (b and 255)
    fun rgb(r: Int, g: Int, b: Int) = argb(255, r, g, b)
    fun alpha(c: Int) = c ushr 24; fun red(c: Int) = c shr 16 and 255; fun green(c: Int) = c shr 8 and 255; fun blue(c: Int) = c and 255
    private val named = mapOf("black" to BLACK, "white" to WHITE, "red" to RED, "green" to GREEN, "blue" to BLUE, "gray" to GRAY, "grey" to GRAY, "yellow" to YELLOW, "transparent" to TRANSPARENT)
    fun parseColor(s: String): Int {
        val t = s.trim()
        if (t.startsWith("#")) {
            val h = t.substring(1)
            return when (h.length) {
                6 -> (0xFF000000 or h.toLong(16)).toInt()
                8 -> h.toLong(16).toInt()
                3 -> parseColor("#" + h.map { "$it$it" }.joinToString(""))
                else -> throw IllegalArgumentException("Unknown color")
            }
        }
        return named[t.lowercase()] ?: throw IllegalArgumentException("Unknown color")
    }
}

class Bitmap internal constructor(val skia: org.jetbrains.skia.Bitmap) {
    enum class Config { ARGB_8888, RGB_565, ALPHA_8 }
    enum class CompressFormat { JPEG, PNG, WEBP, WEBP_LOSSY, WEBP_LOSSLESS }
    val width get() = skia.width
    val height get() = skia.height
    var isRecycled = false; private set
    fun recycle() { isRecycled = true }
    fun getPixel(x: Int, y: Int): Int = skia.getColor(x, y)
    fun setPixel(x: Int, y: Int, c: Int) { skia.erase(c, IRect.makeXYWH(x, y, 1, 1)) }
    fun eraseColor(c: Int) { skia.erase(c) }
    fun image(): Image = Image.makeFromBitmap(skia)
    fun compress(format: CompressFormat, quality: Int, out: OutputStream): Boolean {
        val f = when (format) { CompressFormat.PNG -> EncodedImageFormat.PNG; CompressFormat.JPEG -> EncodedImageFormat.JPEG; else -> EncodedImageFormat.WEBP }
        val data = image().encodeToData(f, quality) ?: return false
        out.write(data.bytes); return true
    }
    companion object {
        fun createBitmap(w: Int, h: Int, config: Config): Bitmap = Bitmap(org.jetbrains.skia.Bitmap().apply { allocN32Pixels(w.coerceAtLeast(1), h.coerceAtLeast(1)); erase(0) })
        fun createScaledBitmap(src: Bitmap, w: Int, h: Int, filter: Boolean): Bitmap {
            val out = createBitmap(w, h, Config.ARGB_8888)
            org.jetbrains.skia.Canvas(out.skia).drawImageRect(src.image(), org.jetbrains.skia.Rect.makeWH(src.width.toFloat(), src.height.toFloat()), org.jetbrains.skia.Rect.makeWH(w.toFloat(), h.toFloat()), SamplingMode.LINEAR, null, true)
            return out
        }
        fun createBitmap(src: Bitmap, x: Int, y: Int, w: Int, h: Int, m: Matrix?, filter: Boolean): Bitmap {
            val mm = m ?: Matrix()
            val pts = floatArrayOf(0f, 0f, w.toFloat(), 0f, 0f, h.toFloat(), w.toFloat(), h.toFloat())
            mm.mapPoints(pts)
            val minX = (0 until 4).minOf { pts[it * 2] }; val maxX = (0 until 4).maxOf { pts[it * 2] }
            val minY = (0 until 4).minOf { pts[it * 2 + 1] }; val maxY = (0 until 4).maxOf { pts[it * 2 + 1] }
            val out = createBitmap(Math.round(maxX - minX), Math.round(maxY - minY), Config.ARGB_8888)
            val c = org.jetbrains.skia.Canvas(out.skia)
            c.translate(-minX, -minY); c.concat(mm.m33())
            c.drawImageRect(src.image(), org.jetbrains.skia.Rect.makeXYWH(x.toFloat(), y.toFloat(), w.toFloat(), h.toFloat()), org.jetbrains.skia.Rect.makeWH(w.toFloat(), h.toFloat()), SamplingMode.LINEAR, null, true)
            return out
        }
        fun fromImage(img: Image): Bitmap { val b = createBitmap(img.width, img.height, Config.ARGB_8888); org.jetbrains.skia.Canvas(b.skia).drawImage(img, 0f, 0f); return b }
    }
}

object BitmapFactory {
    class Options { var inJustDecodeBounds = false; var inSampleSize = 1; var outWidth = -1; var outHeight = -1; var outMimeType: String? = null }
    fun decodeByteArray(data: ByteArray, off: Int, len: Int, opts: Options? = null): Bitmap? {
        val img = runCatching { Image.makeFromEncoded(if (off == 0 && len == data.size) data else data.copyOfRange(off, off + len)) }.getOrNull() ?: return null
        opts?.outWidth = img.width; opts?.outHeight = img.height
        if (opts?.inJustDecodeBounds == true) return null
        val s = (opts?.inSampleSize ?: 1).coerceAtLeast(1)
        val full = Bitmap.fromImage(img)
        return if (s > 1) Bitmap.createScaledBitmap(full, (img.width / s).coerceAtLeast(1), (img.height / s).coerceAtLeast(1), true) else full
    }
    fun decodeByteArray(data: ByteArray, off: Int, len: Int): Bitmap? = decodeByteArray(data, off, len, null)
    fun decodeFile(path: String, opts: Options? = null): Bitmap? = runCatching { java.io.File(path).readBytes() }.getOrNull()?.let { decodeByteArray(it, 0, it.size, opts) }
    fun decodeFile(path: String): Bitmap? = decodeFile(path, null)
    fun decodeStream(s: InputStream?): Bitmap? = s?.readBytes()?.let { decodeByteArray(it, 0, it.size, null) }
}

open class Shader internal constructor(internal val make: () -> org.jetbrains.skia.Shader) {
    enum class TileMode { CLAMP, REPEAT, MIRROR }
    internal var local: Matrix? = null
    fun setLocalMatrix(m: Matrix?) { local = m }
    internal fun skia(): org.jetbrains.skia.Shader = local?.let { make().makeWithLocalMatrix(it.m33()) } ?: make()
}
private fun tile(t: Shader.TileMode) = when (t) { Shader.TileMode.CLAMP -> FilterTileMode.CLAMP; Shader.TileMode.REPEAT -> FilterTileMode.REPEAT; Shader.TileMode.MIRROR -> FilterTileMode.MIRROR }
private fun style(t: Shader.TileMode) = GradientStyle(tile(t), true, null)
class LinearGradient : Shader {
    constructor(x0: Float, y0: Float, x1: Float, y1: Float, c0: Int, c1: Int, t: TileMode) : super({ org.jetbrains.skia.Shader.makeLinearGradient(x0, y0, x1, y1, intArrayOf(c0, c1), null, style(t)) })
    constructor(x0: Float, y0: Float, x1: Float, y1: Float, colors: IntArray, pos: FloatArray?, t: TileMode) : super({ org.jetbrains.skia.Shader.makeLinearGradient(x0, y0, x1, y1, colors, pos, style(t)) })
}
class RadialGradient : Shader {
    constructor(x: Float, y: Float, r: Float, c0: Int, c1: Int, t: TileMode) : super({ org.jetbrains.skia.Shader.makeRadialGradient(x, y, r, intArrayOf(c0, c1), null, style(t)) })
    constructor(x: Float, y: Float, r: Float, colors: IntArray, pos: FloatArray?, t: TileMode) : super({ org.jetbrains.skia.Shader.makeRadialGradient(x, y, r, colors, pos, style(t)) })
}

class PorterDuff { enum class Mode { CLEAR, SRC, DST, SRC_OVER, DST_OVER, SRC_IN, DST_IN, SRC_OUT, DST_OUT, SRC_ATOP, DST_ATOP, XOR, ADD, MULTIPLY, SCREEN, OVERLAY } }
open class Xfermode
class PorterDuffXfermode(val mode: PorterDuff.Mode) : Xfermode()
private fun blend(m: PorterDuff.Mode) = when (m) {
    PorterDuff.Mode.CLEAR -> BlendMode.CLEAR; PorterDuff.Mode.SRC -> BlendMode.SRC; PorterDuff.Mode.DST -> BlendMode.DST; PorterDuff.Mode.SRC_OVER -> BlendMode.SRC_OVER
    PorterDuff.Mode.DST_OVER -> BlendMode.DST_OVER; PorterDuff.Mode.SRC_IN -> BlendMode.SRC_IN; PorterDuff.Mode.DST_IN -> BlendMode.DST_IN; PorterDuff.Mode.SRC_OUT -> BlendMode.SRC_OUT
    PorterDuff.Mode.DST_OUT -> BlendMode.DST_OUT; PorterDuff.Mode.SRC_ATOP -> BlendMode.SRC_ATOP; PorterDuff.Mode.DST_ATOP -> BlendMode.DST_ATOP; PorterDuff.Mode.XOR -> BlendMode.XOR
    PorterDuff.Mode.ADD -> BlendMode.PLUS; PorterDuff.Mode.MULTIPLY -> BlendMode.MULTIPLY; PorterDuff.Mode.SCREEN -> BlendMode.SCREEN; PorterDuff.Mode.OVERLAY -> BlendMode.OVERLAY
}

object Fonts {
    val emoji: Typeface? by lazy { FontMgr.default.matchFamilyStyleCharacter(null, FontStyle.NORMAL, null, 0x1F600) }
    val text: Typeface? by lazy { FontMgr.default.matchFamilyStyle("Segoe UI", FontStyle.NORMAL) ?: FontMgr.default.matchFamilyStyle(null, FontStyle.NORMAL) }
    fun forText(s: String): Typeface? {
        val cp = s.codePointAt(0)
        return if (cp > 0x2000) FontMgr.default.matchFamilyStyleCharacter(null, FontStyle.NORMAL, null, cp) ?: emoji ?: text else text
    }
}

class Paint(flags: Int = 0) {
    companion object { const val ANTI_ALIAS_FLAG = 1; const val FILTER_BITMAP_FLAG = 2; const val DITHER_FLAG = 4 }
    enum class Style { FILL, STROKE, FILL_AND_STROKE }
    enum class Align { LEFT, CENTER, RIGHT }
    enum class Cap { BUTT, ROUND, SQUARE }
    class FontMetrics { var ascent = 0f; var descent = 0f; var top = 0f; var bottom = 0f; var leading = 0f }
    var isAntiAlias = flags and ANTI_ALIAS_FLAG != 0
    var color: Int = Color.BLACK
    var alpha: Int get() = color ushr 24; set(v) { color = (color and 0xFFFFFF) or (v.coerceIn(0, 255) shl 24) }
    var shader: Shader? = null
    var style = Style.FILL
    var strokeWidth = 0f
    var strokeCap = Cap.BUTT
    var textSize = 12f
    var textAlign = Align.LEFT
    var xfermode: Xfermode? = null
    var isFakeBoldText = false
    var typeface: Any? = null
    fun setARGB(a: Int, r: Int, g: Int, b: Int) { color = Color.argb(a, r, g, b) }
    fun font(text: String = "A") = Font(Fonts.forText(text.ifEmpty { "A" }), textSize)
    val fontMetrics: FontMetrics get() = font().metrics.let { m -> FontMetrics().apply { ascent = m.ascent; descent = m.descent; top = m.top; bottom = m.bottom; leading = m.leading } }
    fun measureText(s: String): Float = font(s).measureTextWidth(s)
    internal fun skia(): org.jetbrains.skia.Paint = org.jetbrains.skia.Paint().also { p ->
        p.isAntiAlias = isAntiAlias
        p.color = color
        shader?.let { p.shader = it.skia(); p.alpha = color ushr 24 }
        p.mode = when (style) { Style.FILL -> PaintMode.FILL; Style.STROKE -> PaintMode.STROKE; Style.FILL_AND_STROKE -> PaintMode.STROKE_AND_FILL }
        p.strokeWidth = strokeWidth
        p.strokeCap = when (strokeCap) { Cap.BUTT -> PaintStrokeCap.BUTT; Cap.ROUND -> PaintStrokeCap.ROUND; Cap.SQUARE -> PaintStrokeCap.SQUARE }
        (xfermode as? PorterDuffXfermode)?.let { p.blendMode = blend(it.mode) }
    }
}

class Rect(var left: Int = 0, var top: Int = 0, var right: Int = 0, var bottom: Int = 0) {
    fun width() = right - left; fun height() = bottom - top
    fun set(l: Int, t: Int, r: Int, b: Int) { left = l; top = t; right = r; bottom = b }
}
class RectF(var left: Float = 0f, var top: Float = 0f, var right: Float = 0f, var bottom: Float = 0f) {
    fun set(l: Float, t: Float, r: Float, b: Float) { left = l; top = t; right = r; bottom = b }
    fun width() = right - left; fun height() = bottom - top
    fun centerX() = (left + right) / 2; fun centerY() = (top + bottom) / 2
    internal fun skia() = org.jetbrains.skia.Rect.makeLTRB(left, top, right, bottom)
}

class Matrix {
    private var m = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)
    private fun mul(a: FloatArray, b: FloatArray) = FloatArray(9) { i -> val r = i / 3; val c = i % 3; a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c] }
    fun postScale(sx: Float, sy: Float): Boolean { m = mul(floatArrayOf(sx, 0f, 0f, 0f, sy, 0f, 0f, 0f, 1f), m); return true }
    fun postTranslate(dx: Float, dy: Float): Boolean { m = mul(floatArrayOf(1f, 0f, dx, 0f, 1f, dy, 0f, 0f, 1f), m); return true }
    fun postRotate(deg: Float): Boolean { val r = Math.toRadians(deg.toDouble()); val c = Math.cos(r).toFloat(); val s = Math.sin(r).toFloat(); m = mul(floatArrayOf(c, -s, 0f, s, c, 0f, 0f, 0f, 1f), m); return true }
    fun preScale(sx: Float, sy: Float): Boolean { m = mul(m, floatArrayOf(sx, 0f, 0f, 0f, sy, 0f, 0f, 0f, 1f)); return true }
    fun preTranslate(dx: Float, dy: Float): Boolean { m = mul(m, floatArrayOf(1f, 0f, dx, 0f, 1f, dy, 0f, 0f, 1f)); return true }
    fun setScale(sx: Float, sy: Float) { m = floatArrayOf(sx, 0f, 0f, 0f, sy, 0f, 0f, 0f, 1f) }
    fun reset() { m = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f) }
    fun mapPoints(p: FloatArray) { var i = 0; while (i + 1 < p.size) { val x = p[i]; val y = p[i + 1]; p[i] = m[0] * x + m[1] * y + m[2]; p[i + 1] = m[3] * x + m[4] * y + m[5]; i += 2 } }
    internal fun m33() = Matrix33(*m)
}

class Path {
    internal val skia = org.jetbrains.skia.Path()
    enum class Direction { CW, CCW }
    fun moveTo(x: Float, y: Float) { skia.moveTo(x, y) }
    fun lineTo(x: Float, y: Float) { skia.lineTo(x, y) }
    fun quadTo(x1: Float, y1: Float, x2: Float, y2: Float) { skia.quadTo(x1, y1, x2, y2) }
    fun cubicTo(x1: Float, y1: Float, x2: Float, y2: Float, x3: Float, y3: Float) { skia.cubicTo(x1, y1, x2, y2, x3, y3) }
    fun rLineTo(dx: Float, dy: Float) { skia.rLineTo(dx, dy) }
    fun close() { skia.closePath() }
    fun reset() { skia.reset() }
    fun addCircle(x: Float, y: Float, r: Float, d: Direction) { skia.addCircle(x, y, r) }
    fun addOval(r: RectF, d: Direction) { skia.addOval(r.skia()) }
    fun addRect(l: Float, t: Float, r: Float, b: Float, d: Direction) { skia.addRect(org.jetbrains.skia.Rect.makeLTRB(l, t, r, b)) }
    fun addRoundRect(r: RectF, rx: Float, ry: Float, d: Direction) { skia.addRRect(org.jetbrains.skia.RRect.makeLTRB(r.left, r.top, r.right, r.bottom, rx, ry)) }
}

class Canvas(private val c: org.jetbrains.skia.Canvas) {
    constructor(b: Bitmap) : this(org.jetbrains.skia.Canvas(b.skia))
    val skia get() = c
    fun save(): Int = c.save()
    fun restore() { c.restore() }
    fun restoreToCount(n: Int) { c.restoreToCount(n) }
    fun translate(dx: Float, dy: Float) { c.translate(dx, dy) }
    fun scale(sx: Float, sy: Float) { c.scale(sx, sy) }
    fun scale(sx: Float, sy: Float, px: Float, py: Float) { c.translate(px, py); c.scale(sx, sy); c.translate(-px, -py) }
    fun rotate(deg: Float) { c.rotate(deg) }
    fun rotate(deg: Float, px: Float, py: Float) { c.rotate(deg, px, py) }
    fun skew(sx: Float, sy: Float) { c.skew(sx, sy) }
    fun concat(m: Matrix?) { m?.let { c.concat(it.m33()) } }
    fun drawColor(color: Int) { c.drawPaint(org.jetbrains.skia.Paint().apply { this.color = color; blendMode = BlendMode.SRC_OVER }) }
    fun drawColor(color: Int, mode: PorterDuff.Mode) { if (mode == PorterDuff.Mode.CLEAR) c.clear(0) else c.drawPaint(org.jetbrains.skia.Paint().apply { this.color = color; blendMode = blend(mode) }) }
    fun drawRect(l: Float, t: Float, r: Float, b: Float, p: Paint) { c.drawRect(org.jetbrains.skia.Rect.makeLTRB(l, t, r, b), p.skia()) }
    fun drawRect(r: RectF, p: Paint) { c.drawRect(r.skia(), p.skia()) }
    fun drawRoundRect(r: RectF, rx: Float, ry: Float, p: Paint) { c.drawRRect(org.jetbrains.skia.RRect.makeLTRB(r.left, r.top, r.right, r.bottom, rx, ry), p.skia()) }
    fun drawRoundRect(l: Float, t: Float, r: Float, b: Float, rx: Float, ry: Float, p: Paint) { c.drawRRect(org.jetbrains.skia.RRect.makeLTRB(l, t, r, b, rx, ry), p.skia()) }
    fun drawCircle(x: Float, y: Float, r: Float, p: Paint) { c.drawCircle(x, y, r, p.skia()) }
    fun drawOval(r: RectF, p: Paint) { c.drawOval(r.skia(), p.skia()) }
    fun drawOval(l: Float, t: Float, r: Float, b: Float, p: Paint) { c.drawOval(org.jetbrains.skia.Rect.makeLTRB(l, t, r, b), p.skia()) }
    fun drawLine(x0: Float, y0: Float, x1: Float, y1: Float, p: Paint) { c.drawLine(x0, y0, x1, y1, p.skia()) }
    fun drawArc(r: RectF, start: Float, sweep: Float, center: Boolean, p: Paint) { c.drawArc(r.left, r.top, r.right, r.bottom, start, sweep, center, p.skia()) }
    fun drawPath(path: Path, p: Paint) { c.drawPath(path.skia, p.skia()) }
    fun drawText(s: String, x: Float, y: Float, p: Paint) {
        val f = p.font(s); val w = f.measureTextWidth(s)
        val dx = when (p.textAlign) { Paint.Align.LEFT -> 0f; Paint.Align.CENTER -> -w / 2; Paint.Align.RIGHT -> -w }
        c.drawString(s, x + dx, y, f, p.skia())
    }
    fun drawBitmap(b: Bitmap, x: Float, y: Float, p: Paint?) { c.drawImage(b.image(), x, y, p?.skia()) }
    fun drawBitmap(b: Bitmap, src: Rect?, dst: RectF, p: Paint?) {
        val s = src?.let { org.jetbrains.skia.Rect.makeLTRB(it.left.toFloat(), it.top.toFloat(), it.right.toFloat(), it.bottom.toFloat()) } ?: org.jetbrains.skia.Rect.makeWH(b.width.toFloat(), b.height.toFloat())
        c.drawImageRect(b.image(), s, dst.skia(), SamplingMode.LINEAR, p?.skia(), true)
    }
    fun drawBitmap(b: Bitmap, src: Rect?, dst: Rect, p: Paint?) = drawBitmap(b, src, RectF(dst.left.toFloat(), dst.top.toFloat(), dst.right.toFloat(), dst.bottom.toFloat()), p)
    fun drawBitmap(b: Bitmap, m: Matrix, p: Paint?) { c.save(); c.concat(m.m33()); c.drawImage(b.image(), 0f, 0f, p?.skia()); c.restore() }
}
