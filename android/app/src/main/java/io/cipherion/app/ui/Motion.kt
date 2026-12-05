package io.cipherion.app.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithContent
import kotlinx.coroutines.launch
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import kotlin.math.PI
import kotlin.math.sin

// Движение интерфейса, перенесённое с сайта (animations.css, fx-motion.js, fx.css, newyear.css, halloween.css).
// Всё выключается переключателем «Анимации интерфейса» и системным «Убрать анимацию».

private val Spring = CubicBezierEasing(.2f, .9f, .25f, 1.12f)
private val MsgEase = CubicBezierEasing(.25f, .8f, .25f, 1f)

// ---------- появление сообщений и строк списка (animations.js → tracker) ----------

enum class Enter { None, Open, In }

/**
 * Что анимировать после очередной перерисовки: открыли другой чат — последние [limit] плавно проявляются,
 * пришло новое — «въезжают» только последние [lastN] из новых. Остальное появляется сразу, как на сайте.
 */
class EnterTracker(private val lastN: Int = 3, private val limit: Int = 8) {
    private var prev: Set<String> = emptySet()
    private var lastKeys: List<String>? = null
    private val pending = HashMap<String, Enter>()
    fun update(keys: List<String>) {
        if (keys == lastKeys) return
        lastKeys = keys
        val overlap = keys.any { it in prev }
        val fresh = keys.filter { it !in prev }
        prev = keys.toHashSet()
        if (fresh.isEmpty() || !motionOn()) return
        if (!overlap) keys.takeLast(limit).forEach { pending[it] = Enter.Open }
        else { val tail = keys.takeLast(lastN).toSet(); fresh.filter { it in tail }.forEach { pending[it] = Enter.In } }
    }
    /** Забирает отметку: второй раз (после прокрутки туда-обратно) элемент уже не анимируется. */
    fun take(key: String): Enter = pending.remove(key) ?: Enter.None
}

/** msg-in / msg-in-own / msg-fade / item-in из animations.css. */
fun Modifier.enterMotion(kind: Enter, own: Boolean = false, list: Boolean = false): Modifier = composed {
    if (kind == Enter.None) return@composed this
    val p = remember { Animatable(0f) }
    LaunchedEffect(Unit) { p.animateTo(1f, tween(if (kind == Enter.Open && !list) 180 else 200, easing = if (kind == Enter.In && !list) MsgEase else FastOutSlowInEasing)) }
    val density = LocalDensity.current.density
    graphicsLayer {
        val v = p.value
        alpha = v
        if (kind == Enter.In && !list) {
            translationX = (1 - v) * (if (own) 6f else -6f) * density
            translationY = (1 - v) * 8f * density
            scaleX = .97f + .03f * v; scaleY = scaleX
            transformOrigin = TransformOrigin(if (own) 1f else 0f, 1f)
        }
    }
}

// ---------- большие эмодзи (fx-motion.js: настроение и разлёт по нажатию) ----------

private fun pictographic(cp: Int) = cp >= 0x1F000 || cp in 0x2600..0x27BF || cp in 0x2B00..0x2BFF || cp in 0x2190..0x21FF || cp in 0x2300..0x23FF ||
    cp in 0x2900..0x297F || cp in 0x3030..0x303D || cp == 0x00A9 || cp == 0x00AE || cp == 0x203C || cp == 0x2049 || cp == 0x2122 || cp == 0x2139 || cp in 0x25A0..0x25FF || cp == 0x3297 || cp == 0x3299
private fun joiner(cp: Int) = cp == 0x200D || cp == 0xFE0F || cp == 0x20E3 || cp in 0xE0020..0xE007F

/** Сколько эмодзи в сообщении, если в нём только 1–3 эмодзи (jumboSize в emoji-data.js), иначе 0. */
fun jumboSize(text: String): Int {
    val value = text.trim()
    if (value.isEmpty() || value.length > 64 || value.all { it.isDigit() || it == '#' || it == '*' || it.isWhitespace() }) return 0
    var i = 0
    while (i < value.length) {
        val cp = value.codePointAt(i)
        if (!(pictographic(cp) || joiner(cp) || Character.isWhitespace(cp) || (cp in '0'.code..'9'.code) || cp == '#'.code || cp == '*'.code)) return 0
        i += Character.charCount(cp)
    }
    val it = java.text.BreakIterator.getCharacterInstance(); it.setText(value.filterNot { c -> c.isWhitespace() })
    var count = 0; while (it.next() != java.text.BreakIterator.DONE) count++
    return if (count in 1..3) count else 0
}

private val Moods = listOf(
    Regex("^(❤️|🧡|💛|💚|💙|💜|🖤|🤍|🤎|💖|💗|💓|💞|💕|❤️‍🔥|🩷|🩵|🩶)+$") to "beat", Regex("^(😂|🤣|😆|😹)+$") to "shake",
    Regex("^(🔥|✨|⚡|💥|🌟|⭐)+$") to "flicker", Regex("^(👍|👋|🙌|👏|🤝|✌️|🤙)+$") to "wave", Regex("^(🎉|🥳|🎊|🎈|🎁|🍾)+$") to "pop",
    Regex("^(😍|🥰|😘|😻)+$") to "beat", Regex("^(😢|😭|🥺|😿)+$") to "sob",
)
private fun mood(text: String) = Moods.firstOrNull { it.first.matches(text) }?.second ?: "float"

/** Кадр: доля времени и (масштаб X, масштаб Y, поворот, сдвиг Y в dp). */
private class Key(val at: Float, val sx: Float = 1f, val sy: Float = sx, val r: Float = 0f, val ty: Float = 0f)
private val MoodFrames = mapOf(
    "beat" to listOf(Key(0f), Key(.12f, 1.18f), Key(.24f, .96f), Key(.32f, 1.1f), Key(.4f), Key(1f)),
    "shake" to listOf(Key(0f), Key(.15f, 1.05f, r = -9f), Key(.3f, r = 8f), Key(.45f, 1.05f, r = -6f), Key(.6f, r = 4f), Key(.75f), Key(1f)),
    "flicker" to listOf(Key(0f), Key(.2f, 1.06f, 1.12f), Key(.4f, .97f, 1.02f), Key(.6f, 1.04f, 1.1f), Key(.8f, 1f, .98f), Key(1f)),
    "wave" to listOf(Key(0f), Key(.1f, r = -16f), Key(.2f, r = 12f), Key(.3f, r = -16f), Key(.4f, r = 12f), Key(.6f), Key(1f)),
    "pop" to listOf(Key(0f), Key(.25f, 1.06f, ty = -14f), Key(.45f, 1.08f, .92f), Key(.6f, ty = -5f), Key(1f)),
    "sob" to listOf(Key(0f), Key(.2f, 1.03f, .96f, ty = 2f), Key(.4f, ty = -1f), Key(.6f, 1.03f, .96f, ty = 2f), Key(.8f, ty = -1f), Key(1f)),
    "float" to listOf(Key(0f), Key(.5f, r = -3f, ty = -6f), Key(1f)),
)
private fun ease(x: Float) = FastOutSlowInEasing.transform(x)
private fun sample(frames: List<Key>, t: Float): Key {
    val b = frames.indexOfFirst { it.at >= t }.coerceAtLeast(1); val a = frames[b - 1]; val z = frames[b]
    val k = ease(((t - a.at) / (z.at - a.at)).coerceIn(0f, 1f))
    fun mix(x: Float, y: Float) = x + (y - x) * k
    return Key(t, mix(a.sx, z.sx), mix(a.sy, z.sy), mix(a.r, z.r), mix(a.ty, z.ty))
}

/** Сообщение из 1–3 эмодзи: крупно, без пузыря; новое «выпрыгивает», потом трижды двигается по настроению. */
@Composable
fun JumboEmoji(text: String, size: Int, fresh: Boolean) {
    val moodName = remember(text) { mood(text.filterNot { it.isWhitespace() }) }
    val frames = MoodFrames.getValue(moodName)
    val period = if (moodName == "float") 2600 else 1600
    val intro = remember { Animatable(if (fresh && motionOn()) 0f else 1f) }
    val play = remember { Animatable(0f) }
    val tap = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        if (!motionOn()) return@LaunchedEffect
        if (intro.value < 1f) intro.animateTo(1f, tween(520, easing = Spring))
        play.animateTo(3f, tween(period * 3, easing = LinearEasing))
    }
    var origin by remember { mutableStateOf(Offset.Zero) }
    val density = LocalDensity.current.density
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    Text(text, fontSize = when (size) { 1 -> 64.sp; 2 -> 52.sp; else -> 42.sp }, lineHeight = when (size) { 1 -> 70.sp; 2 -> 58.sp; else -> 47.sp },
        modifier = Modifier.padding(top = 2.dp, bottom = 4.dp)
            .onGloballyPositioned { origin = it.boundsInRoot().topLeft }
            .pointerInput(text) {
                detectTapGestures { pos ->
                    val first = java.text.BreakIterator.getCharacterInstance().let { b -> b.setText(text.trim()); val e = b.next(); text.trim().substring(0, e) }
                    if (emojiBurst(first, (origin.x + pos.x) / density, (origin.y + pos.y) / density))
                        scope.launch { tap.snapTo(0f); tap.animateTo(1f, tween(420, easing = Spring)) }
                }
            }
            .graphicsLayer {
                val i = intro.value
                val k = if (play.value in 0f..3f && play.value < 3f) sample(frames, play.value % 1f) else Key(1f)
                val bump = 1f + .3f * sin(tap.value * PI.toFloat())
                // Появление: scale(.2) rotate(-12°) → scale(1.18) rotate(4°) на 60% → обычный размер.
                val introScale = if (i < .6f) .2f + (1.18f - .2f) * (i / .6f) else 1.18f + (1f - 1.18f) * ((i - .6f) / .4f)
                val introRot = if (i < .6f) -12f + 16f * (i / .6f) else 4f - 4f * ((i - .6f) / .4f)
                alpha = (i / .6f).coerceIn(0f, 1f)
                scaleX = k.sx * introScale * bump; scaleY = k.sy * introScale * bump
                rotationZ = k.r + introRot
                translationY = k.ty * density
                transformOrigin = if (moodName == "wave") TransformOrigin(.7f, .9f) else TransformOrigin(.5f, .85f)
            })
}

// ---------- мелкие движения: покачивание, блик, нажатие ----------

/** ny-bob / hw-bob: значок баннера покачивается. */
fun Modifier.bob(degrees: Float, periodMs: Int): Modifier = composed {
    if (!motionOn()) return@composed this
    val t by rememberInfiniteTransition(label = "bob").animateFloat(0f, 1f, infiniteRepeatable(tween(periodMs, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "bob")
    val density = LocalDensity.current.density
    graphicsLayer { translationY = -3f * density * t; rotationZ = degrees * t }
}

/** ny-shine: по баннеру раз в несколько секунд проходит блик. */
fun Modifier.shine(): Modifier = composed {
    if (!motionOn()) return@composed this
    val t by rememberInfiniteTransition(label = "shine").animateFloat(0f, 1f, infiniteRepeatable(tween(5000, delayMillis = 1500, easing = FastOutSlowInEasing)), label = "shine")
    drawWithContent {
        drawContent()
        val w = size.width; val x = (-1f + 2.5f * (t / .4f).coerceAtMost(1f)) * w
        drawRect(Brush.linearGradient(listOf(Color.Transparent, Color(0x1FFFFFFF), Color.Transparent), start = Offset(x - w * .15f, 0f), end = Offset(x + w * .15f, size.height)))
    }
}

/** Кнопка чуть сжимается под пальцем (.primary:active, .tgp-action:active). */
fun Modifier.pressScale(pressed: Boolean): Modifier = composed {
    val s by androidx.compose.animation.core.animateFloatAsState(if (pressed && motionOn()) .92f else 1f, tween(150), label = "press")
    graphicsLayer { scaleX = s; scaleY = s }
}

// ---------- сезонные слои: снег, гирлянда, луна и туман, летучие мыши ----------

/** Снег поверх приложения (ny-snow): 42 снежинки, нажатия проходят сквозь. */
@Composable
fun SnowLayer() {
    val time by rememberInfiniteTransition(label = "snow").animateFloat(0f, 600f, infiniteRepeatable(tween(600_000, easing = LinearEasing)), label = "t")
    Canvas(Modifier.fillMaxSize()) {
        val d = density
        for (i in 0 until 42) {
            val size = (4 + (i * 7) % 9) * d
            val left = (((i * 37) % 100) + (i % 3) * .3f) / 100f * this.size.width
            val dur = 9f + (i * 13) % 11
            val delay = -((i * 17) % 19).toFloat()
            val drift = ((i % 5) - 2) * 14f * d
            val opacity = .35f + ((i * 11) % 6) / 10f
            val k = (((time - delay) % dur) + dur) % dur / dur
            val x = left + drift * k; val y = -12 * d + k * (this.size.height * 1.05f + 12 * d)
            drawCircle(Brush.radialGradient(listOf(Color.White.copy(alpha = opacity), Color.White.copy(alpha = opacity), Color.Transparent), center = Offset(x, y), radius = size / 2 * 1.4f), size / 2 * 1.4f, Offset(x, y))
        }
    }
}

/** Гирлянда над списком чатов (ny-garland): 16 лампочек мигают по очереди. */
@Composable
fun Garland(modifier: Modifier = Modifier) {
    val on = motionOn()
    val time by rememberInfiniteTransition(label = "garland").animateFloat(0f, 2.4f, infiniteRepeatable(tween(2400, easing = LinearEasing)), label = "t")
    val colors = listOf(Color(0xFFFF5A6E), Color(0xFFFFD166), Color(0xFF5CE1A8), Color(0xFF6AB7FF))
    Canvas(modifier.fillMaxWidth().height(22.dp).padding(horizontal = 10.dp)) {
        val d = density
        val step = size.width / 16
        // Провод — дугами между лампочками.
        for (s in 0 until 8) {
            val x0 = s * size.width / 8
            drawArc(Color(0x26FFFFFF), 20f, 140f, false, Offset(x0, -36 * d), androidx.compose.ui.geometry.Size(size.width / 8, 60 * d), style = androidx.compose.ui.graphics.drawscope.Stroke(1.2f * d))
        }
        for (i in 0 until 16) {
            val x = step * i + step / 2
            val y = (8 + 5 * sin(i * .8f)) * d + 5 * d
            val phase = (((time + i * .37f) % 2.4f) / 2.4f)
            val alpha = if (on) 1f - .65f * sin(phase * PI.toFloat()).let { it * it } else 1f
            val c = colors[i % 4]
            drawCircle(c.copy(alpha = .35f * alpha), 8 * d, Offset(x, y))
            withTransform({ scale(1f, 1.43f, Offset(x, y)) }) { drawCircle(c.copy(alpha = alpha), 3.5f * d, Offset(x, y)) }
        }
    }
}

/** Луна и туман в фоне (hw-layer). */
@Composable
fun HalloweenAmbient() {
    val on = motionOn()
    val t1 by rememberInfiniteTransition(label = "fog").animateFloat(0f, 1f, infiniteRepeatable(tween(22_000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "a")
    val t2 by rememberInfiniteTransition(label = "fog2").animateFloat(1f, 0f, infiniteRepeatable(tween(30_000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "b")
    Canvas(Modifier.fillMaxSize()) {
        val d = density; val w = size.width; val h = size.height
        val moon = Offset(w + 40 * d - 90 * d, h * .06f + 90 * d)
        drawCircle(Brush.radialGradient(listOf(Color(0x29FFE7B8), Color(0x29FFB34D), Color.Transparent), center = moon - Offset(18 * d, 18 * d), radius = 130 * d), 90 * d, moon)
        fun fog(top: Float, height: Float, shift: Float, alpha: Float) {
            val dx = if (on) shift * w * .16f else 0f
            drawOval(Brush.radialGradient(listOf(Color(0xFFC4B5FD).copy(alpha = .11f * alpha), Color.Transparent), center = Offset(w * .3f + dx, top + height * .8f), radius = w * .7f), Offset(-w * .4f + dx, top), androidx.compose.ui.geometry.Size(w * 1.8f, height))
            drawOval(Brush.radialGradient(listOf(Color.White.copy(alpha = .07f * alpha), Color.Transparent), center = Offset(w * .7f + dx, top + height * .9f), radius = w * .6f), Offset(-w * .4f + dx, top), androidx.compose.ui.geometry.Size(w * 1.8f, height))
        }
        fog(h * 1.06f - h * .42f, h * .42f, t1, 1f)
        fog(h * .3f, h * .3f, t2, .6f)
    }
}

/** Три летучие мыши изредка пролетают над приложением (hw-bats). */
@Composable
fun BatsLayer() {
    val time by rememberInfiniteTransition(label = "bats").animateFloat(0f, 3720f, infiniteRepeatable(tween(3_720_000, easing = LinearEasing)), label = "t")
    val flap by rememberInfiniteTransition(label = "flap").animateFloat(1f, .5f, infiniteRepeatable(tween(260, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "f")
    Canvas(Modifier.fillMaxWidth().height(androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp.dp * .4f)) {
        val d = density; val vw = size.width; val vh = size.height / .4f
        listOf(Triple(.12f, 30f, 2f to 26f), Triple(.22f, 20f, 9f to 31f), Triple(.06f, 24f, 17f to 28f)).forEach { (top, width, timing) ->
            val (delay, dur) = timing
            val k = (((time - delay) % dur) + dur) % dur / dur
            if (time < delay || k > .21f) return@forEach
            val (x, y) = when { k < .1f -> (k / .1f) * .55f * vw to -.04f * vh * (k / .1f); else -> (.55f + .6f * ((k - .1f) / .1f).coerceAtMost(1f)) * vw to (-.04f + .06f * ((k - .1f) / .1f).coerceAtMost(1f)) * vh }
            val alpha = if (k < .02f) k / .02f * .85f else .85f
            val bw = width * d; val bh = bw * 28 / 64
            val left = -60 * d + x; val topY = top * vh + y
            withTransform({ translate(left, topY); scale(bw / 64f, bh / 28f * flap, Offset.Zero) }) {
                drawPath(BatPath, Color(0xFF07040C).copy(alpha = alpha))
            }
        }
    }
}

private val BatPath = Path().apply {
    // Тот же силуэт, что SVG летучей мыши в halloween.js (viewBox 64×28).
    moveTo(32f, 8f); cubicTo(34f, 4f, 36f, 3f, 37f, 5f); lineTo(38f, 9f); cubicTo(42f, 3f, 50f, 0f, 64f, 4f)
    cubicTo(58f, 6f, 55f, 10f, 55f, 16f); cubicTo(51f, 13f, 47f, 13f, 45f, 17f); cubicTo(43f, 14f, 40f, 14f, 38f, 18f)
    cubicTo(37f, 16f, 35f, 15f, 32f, 15f); cubicTo(29f, 15f, 27f, 16f, 26f, 18f); cubicTo(24f, 14f, 21f, 14f, 19f, 17f)
    cubicTo(17f, 13f, 13f, 13f, 9f, 16f); cubicTo(9f, 10f, 6f, 6f, 0f, 4f); cubicTo(14f, 0f, 22f, 3f, 26f, 9f)
    lineTo(27f, 5f); cubicTo(28f, 3f, 30f, 4f, 32f, 8f); close()
}

/** Сезонное оформление поверх приложения: снег зимой, летучие мыши в ноябре. Включается настройками сезона. */
@Composable
fun SeasonOverlay() {
    val s by CipherionApp.repo.settings.collectAsState()
    CipherionApp.repo.serverInfo.collectAsState().value
    if (!motionOn()) return
    if (Season.newYear(s) && s.optBoolean("newYearFx", true)) SnowLayer()
    if (Season.halloween(s) && s.optBoolean("halloweenFx", true)) BatsLayer()
}

/** Фон под приложением в Хэллоуин: луна и туман. */
@Composable
fun SeasonBackdrop() {
    val s by CipherionApp.repo.settings.collectAsState()
    CipherionApp.repo.serverInfo.collectAsState().value
    if (Season.halloween(s) && s.optBoolean("halloweenFx", true) && motionOn()) HalloweenAmbient()
}
