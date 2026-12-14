package io.cipherion.app.ui

import android.graphics.Bitmap
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Shader
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import io.cipherion.app.CipherionApp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/** Эффекты отправки (server/message-effects.js, public/fx-effects.js): название, подпись, значок. */
val MessageEffects = listOf(
    Triple("confetti", "Конфетти", listOf("🎉")),
    Triple("hearts", "Сердца", listOf("❤️")),
    Triple("fire", "Огонь", listOf("🔥")),
    Triple("fireworks", "Салют", listOf("🎆")),
)

/** Стикеры с эффектом по нажатию, как sticker-effects.js на сайте. */
fun stickerEffect(id: String?): String? = when (id) {
    "v2-cats-1", "v2-robots-1" -> "♥"
    "v2-cats-10", "v2-robots-8", "v2-dev-7" -> "✦"
    else -> null
}

/** Сообщения с эффектом, уже показанные на этом телефоне: эффект виден один раз. */
internal val shownEffects = mutableSetOf<String>()

/**
 * Можно ли двигать интерфейс: «Анимации интерфейса» в настройках (общие с сайтом) и системная
 * «Убрать анимацию» Android — аналог prefers-reduced-motion на сайте.
 */
fun motionOn(): Boolean {
    val repo = CipherionApp.repo
    if (!repo.settings.value.optBoolean("animations", true)) return false
    val scale = runCatching { Settings.Global.getFloat(CipherionApp.instance.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) }.getOrDefault(1f)
    return scale > 0f
}

fun profileEffectsOn() = motionOn() && CipherionApp.repo.settings.value.optBoolean("profileEffects", true)

// ---------- движок: один холст над приложением, рисуется только пока идёт эффект ----------

private val COLORS = listOf("#2de1a4", "#7b5cff", "#ff5e8a", "#ffd166", "#4cc9f0", "#ff9f1c", "#f72585", "#b8f2e6").map { android.graphics.Color.parseColor(it) }
private fun rand(a: Float, b: Float) = a + Math.random().toFloat() * (b - a)
private fun <T> pick(list: List<T>) = list[(Math.random() * list.size).toInt().coerceAtMost(list.size - 1)]
private fun fade(t: Float, duration: Float, tail: Float = 600f) = max(0f, min(1f, (duration - t) / tail))
private fun rgba(r: Int, g: Int, b: Int, a: Float) = android.graphics.Color.argb((a.coerceIn(0f, 1f) * 255).roundToInt(), r, g, b)

/** Сцена, как объект { duration, trails, step } в fx-effects.js. Координаты — в dp, как CSS-пиксели сайта. */
private abstract class Scene(val duration: Float, val trails: Boolean = false) {
    var t = 0f
    abstract fun step(g: android.graphics.Canvas, dt: Float, t: Float, w: Float, h: Float)
}

private object Glyphs {
    private val cache = LinkedHashMap<String, Bitmap>()
    var scale = 2f
    /** Эмодзи рисуется один раз в маленькую картинку и потом штампуется — как glyph() на сайте. */
    fun get(emoji: String, size: Int): Bitmap = cache.getOrPut("$emoji|$size") {
        if (cache.size > 60) cache.remove(cache.keys.first())
        val px = kotlin.math.ceil(size * 1.3 * scale).toInt().coerceAtLeast(2)
        Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888).also { b ->
            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = px / 1.3f }
            val fm = p.fontMetrics
            android.graphics.Canvas(b).drawText(emoji, px / 2f, px / 2f - (fm.ascent + fm.descent) / 2f, p)
        }
    }
}

private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
private val rect = RectF()
private fun android.graphics.Canvas.dot(x: Float, y: Float, r: Float, color: Int, alpha: Float) {
    paint.color = color; paint.alpha = (alpha.coerceIn(0f, 1f) * 255).roundToInt(); drawCircle(x, y, r, paint)
}
private fun android.graphics.Canvas.stamp(img: Bitmap, x: Float, y: Float, size: Float, alpha: Float) {
    paint.alpha = (alpha.coerceIn(0f, 1f) * 255).roundToInt(); rect.set(x - size / 2, y - size / 2, x + size / 2, y + size / 2)
    drawBitmap(img, null, rect, paint); paint.alpha = 255
}

private class Confetti(w: Float, h: Float) : Scene(3400f) {
    class P(var x: Float, var y: Float, var vx: Float, var vy: Float, var r: Float, val vr: Float, var flip: Float, val vf: Float, val c: Int, val s: Float, val delay: Float)
    // Две пушки в нижних углах стреляют вверх и к середине.
    val parts = List(if (w < 600) 110 else 170) { i ->
        val left = i % 2 == 0; val speed = rand(11f, 19f); val angle = rand(.2f, .7f)
        P(if (left) -10f else w + 10, h * rand(.72f, .95f), (if (left) 1 else -1) * sin(angle) * speed, -cos(angle) * speed, rand(0f, 6.28f), rand(-.25f, .25f), rand(0f, 6.28f), rand(.08f, .25f), pick(COLORS), rand(6f, 11f), rand(0f, 260f))
    }
    override fun step(g: android.graphics.Canvas, dt: Float, t: Float, w: Float, h: Float) {
        val a = fade(t, duration, 700f)
        for (p in parts) {
            if (t < p.delay) continue
            p.vy += .32f * dt; p.vx *= .988f.pow(dt); p.vy *= .992f.pow(dt); p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.flip += p.vf * dt
            if (p.y > h + 40) continue
            g.save(); g.translate(p.x, p.y); g.rotate((p.r * 180 / PI).toFloat()); g.scale(1f, cos(p.flip))
            paint.color = p.c; paint.alpha = (a * 255).roundToInt(); g.drawRect(-p.s / 2, -p.s / 3, p.s / 2, -p.s / 3 + p.s * .62f, paint); g.restore()
        }
    }
}

private class Rising(list: List<String>, count: Int, sizes: Pair<Float, Float>, speed: Pair<Float, Float>, duration: Float, embers: Int, w: Float, h: Float) : Scene(duration) {
    class P(val e: String, val x: Float, var y: Float, val vy: Float, val s: Int, val ph: Float, val amp: Float, val delay: Float)
    class S(var x: Float, var y: Float, val vy: Float, val vx: Float, val r: Float, val life: Float, val delay: Float, val c: Int)
    val parts = List(count) { P(pick(list), rand(.05f, .95f) * w, h + rand(20f, 80f), -rand(speed.first, speed.second), rand(sizes.first, sizes.second).roundToInt(), rand(0f, 6.28f), rand(10f, 34f), rand(0f, 1100f)) }
    val sparks = List(embers) { S(rand(0f, w), h + rand(0f, 40f), -rand(1.5f, 4.5f), rand(-.6f, .6f), rand(1.2f, 3.4f), rand(.5f, 1f), rand(0f, 1400f), pick(listOf(0xFFFFB347, 0xFFFF7A18, 0xFFFFD166, 0xFFFF4D2E).map { it.toInt() })) }
    val add = PorterDuffXfermode(PorterDuff.Mode.ADD)
    override fun step(g: android.graphics.Canvas, dt: Float, t: Float, w: Float, h: Float) {
        val a = fade(t, duration, 700f)
        if (sparks.isNotEmpty()) {
            val k = min(1f, t / 400) * a * .55f
            val glow = Paint().apply { shader = LinearGradient(0f, h, 0f, h * .55f, rgba(255, 110, 30, k), rgba(255, 110, 30, 0f), Shader.TileMode.CLAMP) }
            g.drawRect(0f, h * .55f, w, h, glow)
            paint.xfermode = add
            for (s in sparks) {
                if (t < s.delay) continue
                s.x += s.vx * dt + sin((t + s.delay) / 180) * .4f; s.y += s.vy * dt
                g.dot(s.x, s.y, s.r, s.c, a * s.life * (.6f + .4f * sin(t / 60 + s.r)))
            }
            paint.xfermode = null
        }
        for (p in parts) {
            if (t < p.delay) continue
            val life = t - p.delay; p.y += p.vy * dt
            val x = p.x + sin(life / 420 + p.ph) * p.amp; val pop = min(1f, life / 220); val scale = if (pop < 1) .4f + pop * .75f else 1f
            val top = max(0f, min(1f, (p.y + 40) / (h * .35f)))
            g.stamp(Glyphs.get(p.e, p.s), x, p.y, p.s * 1.3f * scale, a * top)
        }
    }
}

private class Fireworks(w: Float, h: Float) : Scene(4300f, trails = true) {
    class B(var x: Float, var y: Float, var vx: Float, var vy: Float, var life: Float, val c: Int)
    class Shell(val x: Float, var y: Float, val ty: Float, var vy: Float, val delay: Float, val c: Int, val c2: Int, var burst: List<B>? = null)
    val shells = List(if (w < 600) 5 else 7) { i -> Shell(rand(.15f, .85f) * w, h + 10, rand(.15f, .45f) * h, 0f, i * rand(260f, 420f), pick(COLORS), pick(COLORS)) }.onEach { it.vy = -sqrt(2 * .22f * (it.y - it.ty)) }
    val add = PorterDuffXfermode(PorterDuff.Mode.ADD)
    override fun step(g: android.graphics.Canvas, dt: Float, t: Float, w: Float, h: Float) {
        val a = fade(t, duration, 800f)
        paint.xfermode = add
        for (s in shells) {
            if (t < s.delay) continue
            val burst = s.burst
            if (burst == null) {
                s.vy += .22f * dt; s.y += s.vy * dt; g.dot(s.x, s.y, 2.4f, 0xFFFFF6D5.toInt(), a)
                if (s.vy >= -.6f) { val n = rand(54f, 80f).roundToInt(); s.burst = List(n) { i -> val ang = i.toFloat() / n * 6.283f + rand(-.05f, .05f); val sp = rand(2.2f, 6.2f); B(s.x, s.y, cos(ang) * sp, sin(ang) * sp, 1f, if (Math.random() < .7) s.c else s.c2) } }
            } else for (p in burst) {
                if (p.life <= 0) continue
                p.vx *= .965f.pow(dt); p.vy = p.vy * .965f.pow(dt) + .07f * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= .0105f * dt
                g.dot(p.x, p.y, 1.9f, p.c, a * max(0f, p.life))
            }
        }
        paint.xfermode = null
    }
}

/** Большой эмодзи разлетается копиями из точки нажатия, потом они падают (emojiBurst на сайте). */
private class Burst(val emoji: String, x: Float, y: Float) : Scene(2200f) {
    class P(var x: Float, var y: Float, var vx: Float, var vy: Float, val s: Int, var r: Float, val vr: Float)
    val parts = List(26) { i -> val ang = i / 26f * 6.283f + rand(-.2f, .2f); val sp = rand(4f, 11f); P(x, y, cos(ang) * sp, sin(ang) * sp - 5, rand(22f, 46f).roundToInt(), rand(-.4f, .4f), rand(-.08f, .08f)) }
    override fun step(g: android.graphics.Canvas, dt: Float, t: Float, w: Float, h: Float) {
        val a = fade(t, duration, 600f)
        for (p in parts) {
            p.vy += .34f * dt; p.vx *= .985f.pow(dt); p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt
            val pop = min(1f, t / 180); val size = p.s * 1.3f * (.3f + .7f * pop)
            g.save(); g.translate(p.x, p.y); g.rotate((p.r * 180 / PI).toFloat()); g.stamp(Glyphs.get(emoji, p.s), 0f, 0f, size, a); g.restore()
        }
    }
}

/** Знак или эмодзи взлетает над экраном россыпью (profile-effect и sticker-burst на сайте). */
private class Sparkle(val glyph: String, val color: Int, val radial: Boolean, w: Float, h: Float) : Scene(if (radial) 1000f else 2100f) {
    val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    val n = if (radial) 18 else 16
    override fun step(g: android.graphics.Canvas, dt: Float, t: Float, w: Float, h: Float) {
        for (i in 0 until n) {
            if (radial) {
                // sticker-burst: из точки 50%/55% по кругу, 1 с, ease-out.
                val k = easeOut(min(1f, t / 1000))
                val ang = i * PI.toFloat() / 9; val dx = cos(ang) * 180; val dy = sin(ang) * 230 - 60
                text.textSize = 26f; text.color = listOf(0xFF8CE7BF, 0xFFFF91B1, 0xFFC6B2FF)[i % 3].toInt(); text.alpha = ((1 - k) * 255).roundToInt()
                g.save(); g.translate(w / 2 + dx * k, h * .55f + dy * k); g.rotate(i * 35f * k); g.scale(.4f + .6f * k, .4f + .6f * k); g.drawText(glyph, 0f, 9f, text); g.restore()
            } else {
                // profile-particle: 16 знаков снизу вверх, 1,5 с, с задержкой 30 мс между ними.
                val local = t - i * 30; if (local < 0) continue
                val k = easeOut(min(1f, local / 1500))
                val alpha = if (k < .3f) k / .3f else 1 - (k - .3f) / .7f
                val y = h * .2f + 60 - 220 * k; val s = .3f + .9f * k
                text.textSize = 28f; text.color = color; text.alpha = (alpha.coerceIn(0f, 1f) * 255).roundToInt()
                g.save(); g.translate(w * ((i * 37) % 100) / 100f + 14, y); g.scale(s, s); g.drawText(glyph, 0f, 10f, text); g.restore()
            }
        }
    }
}
private fun easeOut(x: Float) = 1 - (1 - x) * (1 - x) * (1 - x)

private object FxEngine {
    val scenes = mutableListOf<Scene>()
    var frame by mutableIntStateOf(0)
    var running by mutableStateOf(false)
    var width = 400f; var height = 800f
    fun start(make: (Float, Float) -> Scene): Boolean {
        if (!motionOn()) return false
        scenes += make(width, height); if (scenes.size > 3) scenes.removeAt(0)
        running = true; return true
    }
}

/** Эффект отправки на весь экран (playEffect на сайте). */
fun playEffect(name: String): Boolean = when (name) {
    "confetti" -> FxEngine.start { w, h -> Confetti(w, h) }
    "hearts" -> FxEngine.start { w, h -> Rising(listOf("❤️", "💖", "💕", "💗", "💘", "❤️", "🩷"), 36, 22f to 50f, 2.6f to 5.2f, 4200f, 0, w, h) }
    "fire" -> FxEngine.start { w, h -> Rising(listOf("🔥", "🔥", "🔥", "✨"), 26, 26f to 56f, 3f to 6f, 3800f, 130, w, h) }
    "fireworks" -> FxEngine.start { w, h -> Fireworks(w, h) }
    else -> false
}

private var lastBurst = 0L
/** Россыпь копий эмодзи из точки (в dp от левого верхнего угла экрана); null — из середины. */
fun emojiBurst(emoji: String, x: Float? = null, y: Float? = null): Boolean {
    if (System.currentTimeMillis() - lastBurst < 700) return false
    lastBurst = System.currentTimeMillis()
    return FxEngine.start { w, h -> Burst(emoji, x ?: w / 2, y ?: h * .55f) }
}

private var lastSticker = 0L
fun stickerBurst(glyph: String) {
    if (!profileEffectsOn() || System.currentTimeMillis() - lastSticker < 2000) return
    lastSticker = System.currentTimeMillis()
    FxEngine.start { w, h -> Sparkle(glyph, 0, true, w, h) }
}

private val profileSeen = mutableSetOf<String>()
/** Эффект открытия профиля (profileEffect на сайте): один раз за запуск для каждого человека. */
fun profileEffect(effect: String?, user: String, preview: Boolean = false) {
    if (effect.isNullOrBlank() || effect == "None" || !motionOn() || !preview && (!profileEffectsOn() || !profileSeen.add(user))) return
    val glyph = mapOf("Sparkles" to "✦", "Emerald" to "◆", "Flame" to "▲", "Snow" to "❄", "Aurora" to "●", "Stars" to "★")[effect] ?: "✦"
    FxEngine.start { w, h -> Sparkle(glyph, 0xFFB0FFDB.toInt(), false, w, h) }
}

/** Холст эффектов поверх всего приложения; нажатия проходят сквозь него. */
private class Surface { var bitmap: Bitmap? = null; var canvas: android.graphics.Canvas? = null }

@Composable
fun EffectOverlay() {
    val conf = androidx.compose.ui.platform.LocalConfiguration.current
    FxEngine.width = conf.screenWidthDp.toFloat(); FxEngine.height = conf.screenHeightDp.toFloat()
    if (!FxEngine.running) return
    val surface = androidx.compose.runtime.remember { Surface() }
    val clear = androidx.compose.runtime.remember { Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT); color = android.graphics.Color.argb((.28f * 255).roundToInt(), 0, 0, 0) } }
    LaunchedEffect(Unit) {
        var last = 0L
        while (FxEngine.scenes.isNotEmpty()) {
            withFrameNanos { now ->
                val dt = if (last == 0L) 1f else min(3f, (now - last) / 1_000_000f / 16.67f); last = now
                val g = surface.canvas ?: return@withFrameNanos
                val w = FxEngine.width; val h = FxEngine.height
                // Салют оставляет короткие следы: прошлый кадр гаснет, а не стирается.
                if (FxEngine.scenes.any { it.trails }) g.drawRect(0f, 0f, w, h, clear) else g.drawColor(0, PorterDuff.Mode.CLEAR)
                FxEngine.scenes.removeAll { s -> s.t += dt * 16.67f; s.step(g, dt, s.t, w, h); s.t >= s.duration }
                FxEngine.frame++
            }
        }
        FxEngine.running = false
        surface.bitmap?.recycle(); surface.bitmap = null; surface.canvas = null
    }
    Canvas(Modifier.fillMaxSize()) {
        FxEngine.frame
        val dpr = min(2f, density)
        Glyphs.scale = dpr
        val bw = (size.width / density * dpr).roundToInt().coerceAtLeast(1); val bh = (size.height / density * dpr).roundToInt().coerceAtLeast(1)
        if (surface.bitmap?.width != bw || surface.bitmap?.height != bh) {
            surface.bitmap = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888).also { surface.canvas = android.graphics.Canvas(it).apply { scale(dpr, dpr) } }
        }
        surface.bitmap?.let { b -> drawIntoCanvas { it.nativeCanvas.drawBitmap(b, null, android.graphics.Rect(0, 0, size.width.roundToInt(), size.height.roundToInt()), null) } }
    }
}

/** Какие эффекты уже показаны на этом телефоне (cipherion:fx-played на сайте), последние 300. */
object EffectsPlayed {
    private var set: LinkedHashSet<String>? = null
    private fun load(ctx: android.content.Context): LinkedHashSet<String> = set ?: LinkedHashSet(
        ctx.getSharedPreferences("ui", android.content.Context.MODE_PRIVATE).getString("fx-played", "")!!.split(',').filter { it.isNotBlank() }).also { set = it }
    fun was(ctx: android.content.Context, m: io.cipherion.app.data.Message) = load(ctx).let { m.id in it || (m.clientId != null && m.clientId in it) }
    fun markId(ctx: android.content.Context, id: String) = mark(ctx, id, null)
    fun mark(ctx: android.content.Context, m: io.cipherion.app.data.Message) = mark(ctx, m.id, m.clientId)
    private fun mark(ctx: android.content.Context, id: String, client: String?) {
        val s = load(ctx); s += id; client?.let { s += it }
        while (s.size > 300) s.remove(s.first())
        ctx.getSharedPreferences("ui", android.content.Context.MODE_PRIVATE).edit().putString("fx-played", s.joinToString(",")).apply()
    }
}
