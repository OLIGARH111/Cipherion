// «Жидкое стекло» как на сайте (public/liquid-glass.js, liquid-glass.css), с теми же пружинами:
// линза под активной вкладкой переезжает, тянется по скорости и вспыхивает при нажатии; кнопки
// при нажатии раздуваются стеклом; у переключателей и ползунков стеклянная только ручка.
package io.cipherion.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import io.cipherion.app.CipherionApp
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** Пружина из liquid-glass.js: k — жёсткость, d — затухание; шаг по реальному времени кадра. */
class LgSpring(var x: Float, private val k: Float, private val d: Float) {
    var v = 0f
    var target = x
    fun step(dt: Float) {
        val a = -k * (x - target) - d * v
        v += a * dt
        x += v * dt
    }
    fun settled() = abs(x - target) < 0.0015f && abs(v) < 0.02f
    fun snap(to: Float) { x = to; target = to; v = 0f }
}

private fun clampf(n: Float, a: Float, b: Float) = max(a, min(b, n))

/** Стекло включено (настройка «Жидкое стекло», как body.glass-ui) и анимации не выключены. */
fun glassOn(): Boolean = CipherionApp.repo.settings.value.optBoolean("glass", true)

/**
 * Кадровый цикл, который крутится только пока что-то движется (как kick() на сайте):
 * [kick] будит его, [step] возвращает true, пока анимация не успокоилась.
 */
@Composable
private fun rememberLoop(step: (Float) -> Boolean): () -> Unit {
    var gen by remember { mutableIntStateOf(0) }
    var running by remember { mutableStateOf(false) }
    val current by rememberUpdatedState(step)
    LaunchedEffect(gen) {
        if (gen == 0) return@LaunchedEffect
        running = true
        var last = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            val dt = min(0.034f, (now - last) / 1e9f)
            last = now
            if (!current(dt)) break
        }
        running = false
    }
    return remember { { if (!running) gen++ } }
}

private val Pill = RoundedCornerShape(50)

// ---------- линза навигации (.lg-lens) ----------

/**
 * Состояние линзы для панели вкладок: позиции вкладок задаёт панель (в dp внутри неё),
 * линза рисуется под ними через [LensLayer], а нажатия ловит [lensPress].
 */
class NavLensState internal constructor() {
    internal val pos = LgSpring(0f, 420f, 26f)
    internal val posY = LgSpring(0f, 420f, 26f)
    internal val press = LgSpring(1f, 460f, 16f)
    internal val flash = LgSpring(0f, 70f, 12f)
    internal var stretch = 0f
    internal var ready = false
    internal var tabs: List<Rect> = emptyList()
    internal var selected = 0
    internal var kick: () -> Unit = {}
    // То, что видит отрисовка; меняется на каждом кадре движения.
    internal var x by mutableFloatStateOf(0f)
    internal var y by mutableFloatStateOf(0f)
    internal var sx by mutableFloatStateOf(1f)
    internal var sy by mutableFloatStateOf(1f)
    internal var shine by mutableFloatStateOf(0f)
    internal var w by mutableFloatStateOf(0f)
    internal var h by mutableFloatStateOf(0f)

    private val pad = 3f

    internal fun place() {
        val r = tabs.getOrNull(selected) ?: return
        val tx = r.left + pad
        val ty = r.top + pad
        w = max(8f, r.width - pad * 2)
        h = max(8f, r.height - pad * 2)
        if (!ready) { pos.snap(tx); posY.snap(ty); ready = true }
        pos.target = tx
        posY.target = ty
        paint()
        kick()
    }

    internal fun paint() {
        val horizontal = abs(pos.v) >= abs(posY.v)
        val mag = abs(stretch)
        sx = press.x * (if (horizontal) 1 + mag else 1 - mag * 0.45f)
        sy = press.x * (if (horizontal) 1 - mag * 0.45f else 1 + mag)
        x = pos.x; y = posY.x
        shine = clampf(flash.x, 0f, 1f)
    }

    internal fun step(dt: Float): Boolean {
        if (!motionOn()) {
            pos.snap(pos.target); posY.snap(posY.target); press.snap(1f); flash.snap(0f); stretch = 0f
            paint(); return false
        }
        pos.step(dt); posY.step(dt); press.step(dt); flash.step(dt)
        val speed = if (abs(pos.v) >= abs(posY.v)) pos.v else posY.v
        stretch += (clampf(speed * 0.0036f, -0.42f, 0.42f) - stretch) * min(1f, dt * 16f)
        paint()
        return !pos.settled() || !posY.settled() || !press.settled() || flash.x > 0.01f || abs(stretch) > 0.01f
    }

    internal fun down() { press.target = 1.08f; flash.x = 1f; flash.v = 0f; flash.target = 0f; kick() }
    internal fun up() { press.target = 1f; kick() }
}

@Composable
fun rememberNavLens(): NavLensState {
    val s = remember { NavLensState() }
    s.kick = rememberLoop { dt -> s.step(dt) }
    return s
}

/** Сообщить линзе, где вкладки (в dp внутри панели) и какая выбрана. */
fun NavLensState.update(tabs: List<Rect>, selected: Int) {
    if (tabs == this.tabs && selected == this.selected) return
    this.tabs = tabs
    this.selected = selected
    place()
}

/** Нажатие на панель: линза раздувается и вспыхивает (pointerdown на .nav). Ничего не перехватывает. */
fun Modifier.lensPress(state: NavLensState): Modifier = pointerInput(state) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        if (glassOn()) state.down()
        do {
            val e = awaitPointerEvent(PointerEventPass.Initial)
        } while (e.changes.any { it.pressed })
        state.up()
    }
}

/**
 * Линза под вкладками. [clone] рисует те же вкладки, что и панель, в её полный размер
 * ([navWidth]×[navHeight]): внутри линзы они размыты (.lg-lens-clone — blur(6px) saturate(1.25)).
 */
@Composable
fun BoxScope.LensLayer(state: NavLensState, navWidth: Dp, navHeight: Dp, light: Boolean, clone: @Composable () -> Unit) {
    if (!glassOn() || state.w <= 0f) return
    val density = LocalDensity.current
    Box(
        Modifier.align(Alignment.TopStart)
            .offset { with(density) { IntOffset(state.x.dp.roundToPx(), state.y.dp.roundToPx()) } }
            .size(state.w.dp, state.h.dp)
            .graphicsLayer {
                scaleX = state.sx; scaleY = state.sy
                shadowElevation = with(density) { 10.dp.toPx() }
                shape = Pill; clip = true
                ambientShadowColor = Color.Black.copy(alpha = if (light) .12f else .28f)
                spotShadowColor = Color.Black.copy(alpha = if (light) .12f else .28f)
            }
            .background(
                if (light) Brush.verticalGradient(0f to Color.White.copy(alpha = .78f), .46f to Color.White.copy(alpha = .42f), 1f to Color(0x8CECF8F2))
                else Brush.verticalGradient(0f to Color.White.copy(alpha = .30f), .48f to Color.White.copy(alpha = .12f), 1f to Color(0x6B12241E))
            )
    ) {
        // Размытая копия значков панели, сдвинутая так, что совпадает с настоящими.
        Box(
            Modifier.offset { with(density) { IntOffset(-state.x.dp.roundToPx(), -state.y.dp.roundToPx()) } }
                .requiredSize(navWidth, navHeight)
                .alpha(.9f)
                .blur(6.dp)
        ) { clone() }
        // Блик при нажатии (.lg-shine) и ободок (.lg-rim, inset-тени).
        Box(Modifier.matchParentSize().drawWithContent {
            val shine = state.shine
            if (shine > 0.01f) drawRect(angled(115f, size, listOf(0f to Color.Transparent, .18f to Color.Transparent, .46f to Color.White.copy(alpha = .95f), .64f to Color.Transparent, 1f to Color.Transparent)), alpha = shine, blendMode = BlendMode.Screen)
            insetGlass(light, rim = .45f)
        })
    }
}

/** Линейный градиент под углом как в CSS (deg: 0 — вверх, 90 — вправо). */
private fun angled(deg: Float, size: Size, stops: List<Pair<Float, Color>>): Brush {
    val rad = Math.toRadians(deg.toDouble())
    val dx = sin(rad).toFloat(); val dy = -cos(rad).toFloat()
    val half = (abs(size.width * dx) + abs(size.height * dy)) / 2f
    val c = Offset(size.width / 2, size.height / 2)
    return Brush.linearGradient(*stops.toTypedArray(), start = c - Offset(dx * half, dy * half), end = c + Offset(dx * half, dy * half))
}

/** Внутренние блики стекла: светлая кромка сверху, мягкий свет снизу и тонкий ободок. */
private fun DrawScope.insetGlass(light: Boolean, rim: Float) {
    val r = size.height / 2
    val outline = Path().apply { addRoundRect(androidx.compose.ui.geometry.RoundRect(0f, 0f, size.width, size.height, r, r)) }
    clipPath(outline) {
        // inset 0 1px 0 #fff — кромка сверху
        drawRoundRect(Color.White.copy(alpha = if (light) 1f else .5f), topLeft = Offset(0f, 1.dp.toPx()), size = size, cornerRadius = androidx.compose.ui.geometry.CornerRadius(r, r), style = Stroke(1.dp.toPx()), blendMode = BlendMode.SrcOver, alpha = 1f)
        // inset 0 -8px 14px rgba(255,255,255,.28) — свет снизу
        if (light) drawRect(Brush.verticalGradient(0f to Color.Transparent, .55f to Color.Transparent, 1f to Color.White.copy(alpha = .28f)))
    }
    drawRoundRect(Color.White.copy(alpha = rim), cornerRadius = androidx.compose.ui.geometry.CornerRadius(r, r), style = Stroke(1.dp.toPx()))
}

// ---------- стекло на кнопках при нажатии (trackPress: .lg-fx, .lg-glint, .lg-flash) ----------

/**
 * Кнопка при нажатии раздувается стеклом и тянется за пальцем; в покое выглядит как обычно.
 * [big] — кнопка записи (#record), она раздувается сильнее.
 */
fun Modifier.liquidPress(shape: Shape = CircleShape, big: Boolean = false, solid: Boolean = false): Modifier = composed {
    val scale = remember { LgSpring(1f, 440f, 15f) }
    val stretch = remember { LgSpring(0f, 280f, 16f) }
    val flash = remember { LgSpring(0f, 80f, 14f) }
    var down by remember { mutableStateOf(false) }
    var sc by remember { mutableFloatStateOf(1f) }
    var st by remember { mutableFloatStateOf(0f) }
    var fl by remember { mutableFloatStateOf(0f) }
    var glass by remember { mutableFloatStateOf(0f) }
    fun paint() {
        sc = scale.x; st = stretch.x; fl = clampf(flash.x, 0f, 1f)
        glass = clampf(maxOf(flash.x, if (down) .85f else 0f, (scale.x - 1f) / .16f), 0f, 1f)
    }
    val kick = rememberLoop { dt ->
        if (!down && scale.settled() && stretch.settled() && flash.x <= 0.01f) {
            scale.snap(1f); stretch.snap(0f); flash.snap(0f); paint(); glass = 0f; false
        } else if (!motionOn()) {
            scale.snap(if (down) scale.target else 1f); stretch.snap(0f); flash.snap(0f); paint(); down
        } else { scale.step(dt); stretch.step(dt); flash.step(dt); paint(); true }
    }
    val light = isLightTheme(CipherionApp.repo.settings.value)
    this
        .pointerInput(Unit) {
            awaitEachGesture {
                val first = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                if (!glassOn()) return@awaitEachGesture
                down = true
                scale.target = if (big) 1.22f else 1.16f
                flash.x = 1f; flash.v = 0f; flash.target = 0f
                paint(); kick()
                var total = Offset.Zero
                while (true) {
                    val e = awaitPointerEvent(PointerEventPass.Initial)
                    val ch = e.changes.firstOrNull { it.id == first.id } ?: break
                    if (!ch.pressed) break
                    total += ch.positionChange()
                    val d = if (abs(total.x) > abs(total.y)) total.x else total.y
                    stretch.target = clampf(d / density / 90f, -0.48f, 0.48f)
                    kick()
                }
                down = false; scale.target = 1f; stretch.target = 0f; kick()
            }
        }
        .graphicsLayer {
            scaleX = sc * (1 + abs(st))
            scaleY = sc * (1 - abs(st) * .42f)
        }
        .drawWithContent {
            val g = glass
            if (g <= 0.005f) { drawContent(); return@drawWithContent }
            val outline = shape.createOutline(size, layoutDirection, this)
            val path = Path().apply { when (outline) { is Outline.Rectangle -> addRect(outline.rect); is Outline.Rounded -> addRoundRect(outline.roundRect); is Outline.Generic -> addPath(outline.path) } }
            // .lg-fx — стекло за значком
            val k = .78f + g * .22f
            val fx = Path().apply { addPath(path); }
            withTransformScale(k) {
                clipPath(fx) {
                    if (solid) {
                        drawRect(Brush.radialGradient(0f to Color.White.copy(alpha = .72f), .58f to Color.Transparent, center = Offset(size.width * (.28f + st * .36f), size.height * .16f), radius = size.maxDimension * .85f), alpha = g)
                    } else {
                        drawRect(Brush.verticalGradient(0f to Color.White.copy(alpha = if (light) .78f else .30f), .58f to Color(if (light) 0x57E8F6EE else 0x2BE8F6EE), 1f to Color.White.copy(alpha = if (light) .2f else .1f)), alpha = g)
                        drawRect(Brush.radialGradient(0f to Color.White.copy(alpha = if (light) .98f else .5f), .52f to Color.Transparent, center = Offset(size.width * (.30f + st * .28f), size.height * .18f), radius = size.maxDimension * .8f), alpha = g)
                    }
                }
                if (!solid) drawPath(path, Color.White.copy(alpha = (if (light) .72f else .35f) * g), style = Stroke(.8.dp.toPx()))
            }
            drawContent()
            clipPath(path) {
                // .lg-glint — косой блик поверх значка, поворачивается при растяжении
                drawRect(angled(108f + st * 50f, size, listOf(0f to Color.Transparent, .22f to Color.Transparent, .48f to Color.White.copy(alpha = .95f), .70f to Color.Transparent, 1f to Color.Transparent)), alpha = g * .9f * (if (light) 1f else .55f), blendMode = BlendMode.Screen)
                // .lg-flash — вспышка в момент нажатия
                if (fl > 0.01f) drawRect(Brush.radialGradient(0f to Color.White.copy(alpha = .95f), .62f to Color.Transparent, center = Offset(size.width * (.5f + st * .18f), size.height * .38f), radius = size.maxDimension * .7f), alpha = fl * (if (light) 1f else .6f))
            }
        }
}

private inline fun DrawScope.withTransformScale(k: Float, block: DrawScope.() -> Unit) {
    drawContext.transform.scale(k, k, center)
    try { block() } finally { drawContext.transform.scale(1f / k, 1f / k, center) }
}

// ---------- переключатель со стеклянной ручкой (bindSwitch) ----------

@Composable
fun LiquidSwitch(checked: Boolean, onChange: (Boolean) -> Unit, enabled: Boolean = true) {
    val c = LocalCipher.current
    val pos = remember { LgSpring(if (checked) 1f else 0f, 520f, 22f) }
    val press = remember { LgSpring(1f, 480f, 16f) }
    val stretch = remember { LgSpring(0f, 260f, 15f) }
    val flash = remember { LgSpring(0f, 80f, 14f) }
    var down by remember { mutableStateOf(false) }
    var kx by remember { mutableFloatStateOf(pos.x) }
    var ks by remember { mutableFloatStateOf(1f) }
    var ky by remember { mutableFloatStateOf(1f) }
    var fl by remember { mutableFloatStateOf(0f) }
    val travel = 18f
    fun paint() {
        kx = pos.x
        ks = press.x * (1 + abs(stretch.x)); ky = press.x * (1 - abs(stretch.x) * .55f)
        fl = clampf(flash.x, 0f, 1f)
    }
    val kick = rememberLoop { dt ->
        if (!down && pos.settled() && press.settled() && stretch.settled() && flash.x <= 0.01f) { pos.snap(pos.target); press.snap(1f); stretch.snap(0f); flash.snap(0f); paint(); false }
        else if (!motionOn()) { pos.snap(pos.target); press.snap(1f); stretch.snap(0f); flash.snap(0f); paint(); false }
        else {
            if (!down) pos.step(dt)
            press.step(dt); stretch.step(dt); flash.step(dt)
            if (!down) stretch.target = clampf(pos.v * 0.01f * travel, -0.32f, 0.32f)
            paint(); true
        }
    }
    val onChangeNow by rememberUpdatedState(onChange)
    val checkedNow by rememberUpdatedState(checked)
    LaunchedEffect(checked) {
        if (pos.target != (if (checked) 1f else 0f)) {
            pos.target = if (checked) 1f else 0f
            if (!down) { flash.x = max(flash.x, .8f); flash.target = 0f }
            kick()
        }
    }
    val on = Brush.linearGradient(listOf(c.accent, c.accent.copy(alpha = .78f)))
    Box(
        Modifier.size(46.dp, 28.dp).alpha(if (enabled) 1f else .45f).clip(RoundedCornerShape(20.dp))
            .background(c.muted.copy(alpha = .45f))
            .drawWithContent { drawRect(on, alpha = kx.coerceIn(0f, 1f)); drawContent() }
            .then(if (!enabled) Modifier else Modifier.pointerInput(Unit) {
                awaitEachGesture {
                    val first = awaitFirstDown()
                    down = true
                    val grabbed = pos.x
                    var moved = false
                    var dx = 0f
                    press.target = 1.2f; flash.x = 1f; flash.target = 0f
                    paint(); kick()
                    while (true) {
                        val e = awaitPointerEvent()
                        val ch = e.changes.firstOrNull { it.id == first.id } ?: break
                        if (!ch.pressed) { ch.consume(); break }
                        dx += ch.positionChange().x / density
                        if (abs(dx) > 4) moved = true
                        pos.target = clampf(grabbed + dx / travel, 0f, 1f); pos.x = pos.target
                        stretch.target = clampf(dx / 80f, -.35f, .35f)
                        ch.consume(); paint(); kick()
                    }
                    down = false
                    press.target = 1f; stretch.target = 0f
                    val next = if (moved) pos.x > .5f else !checkedNow
                    pos.target = if (next) 1f else 0f
                    if (next != checkedNow) onChangeNow(next)
                    kick()
                }
            }),
        contentAlignment = Alignment.CenterStart
    ) {
        Box(
            Modifier.offset { IntOffset((3 + kx * travel).dp.roundToPx(), 0) }.size(22.dp)
                .graphicsLayer { scaleX = ks; scaleY = ky; shadowElevation = 3.dp.toPx(); shape = CircleShape; clip = true }
                .background(Brush.verticalGradient(listOf(Color.White, Color.White.copy(alpha = .62f).compositeOver(c.accent.copy(alpha = .15f * kx)))))
                .drawWithContent {
                    drawRect(Brush.radialGradient(0f to Color.White.copy(alpha = fl), .6f to Color.Transparent, center = Offset(size.width * .32f, size.height * .28f), radius = size.width * .7f))
                    drawCircle(Color.White, radius = size.width / 2 - .5.dp.toPx(), style = Stroke(1.dp.toPx()), center = center + Offset(0f, .5.dp.toPx()), alpha = .9f)
                }
        )
    }
}

private fun Color.compositeOver(bg: Color): Color {
    val a = alpha + bg.alpha * (1 - alpha)
    if (a == 0f) return Color.Transparent
    return Color((red * alpha + bg.red * bg.alpha * (1 - alpha)) / a, (green * alpha + bg.green * bg.alpha * (1 - alpha)) / a, (blue * alpha + bg.blue * bg.alpha * (1 - alpha)) / a, a)
}

private fun Modifier.clip(shape: Shape) = this.then(Modifier.graphicsLayer { this.shape = shape; clip = true })

// ---------- ползунок со стеклянной ручкой (bindRange) ----------

/** Ползунок как input[type=range] на сайте: тонкая дорожка и стеклянная ручка, которая тянется при движении. */
@Composable
fun LiquidSlider(
    value: Float, onValueChange: (Float) -> Unit, modifier: Modifier = Modifier,
    valueRange: ClosedFloatingPointRange<Float> = 0f..1f, steps: Int = 0,
    onValueChangeFinished: (() -> Unit)? = null, @Suppress("UNUSED_PARAMETER") colors: Any? = null,
) {
    val c = LocalCipher.current
    val press = remember { LgSpring(1f, 460f, 16f) }
    val stretch = remember { LgSpring(0f, 240f, 14f) }
    val flash = remember { LgSpring(0f, 80f, 14f) }
    var down by remember { mutableStateOf(false) }
    var ks by remember { mutableFloatStateOf(1f) }
    var ky by remember { mutableFloatStateOf(1f) }
    var fl by remember { mutableFloatStateOf(0f) }
    fun paint() { ks = press.x * (1 + abs(stretch.x)); ky = press.x * (1 - abs(stretch.x) * .5f); fl = clampf(flash.x, 0f, 1f) }
    val kick = rememberLoop { dt ->
        if (!down && press.settled() && stretch.settled() && flash.x <= 0.01f) { press.snap(1f); stretch.snap(0f); flash.snap(0f); paint(); false }
        else if (!motionOn()) { press.snap(1f); stretch.snap(0f); flash.snap(0f); paint(); down }
        else { press.step(dt); stretch.step(dt); flash.step(dt); if (!down) stretch.target *= 0.02f; paint(); true }
    }
    val onChange by rememberUpdatedState(onValueChange)
    val onFinished by rememberUpdatedState(onValueChangeFinished)
    var width by remember { mutableFloatStateOf(1f) }
    val span = valueRange.endInclusive - valueRange.start
    fun valueAt(x: Float, thumb: Float): Float {
        val f = clampf((x - thumb / 2) / max(1f, width - thumb), 0f, 1f)
        var v = valueRange.start + f * span
        if (steps > 0) { val n = steps + 1; v = valueRange.start + Math.round((v - valueRange.start) / span * n) * span / n }
        return v
    }
    val pct = if (span == 0f) 0f else clampf((value - valueRange.start) / span, 0f, 1f)
    Box(
        modifier.fillMaxWidthSafe().height(28.dp)
            .onSizeChanged { width = it.width.toFloat() }
            .pointerInput(valueRange, steps) {
                val thumb = 22.dp.toPx()
                awaitEachGesture {
                    val first = awaitFirstDown()
                    down = true; press.target = 1.2f; flash.x = 1f; flash.target = 0f; paint(); kick()
                    onChange(valueAt(first.position.x, thumb)); first.consume()
                    var lastX = first.position.x
                    while (true) {
                        val e = awaitPointerEvent()
                        val ch = e.changes.firstOrNull { it.id == first.id } ?: break
                        if (!ch.pressed) { ch.consume(); break }
                        stretch.target = clampf((ch.position.x - lastX) / density * 0.05f, -.4f, .4f)
                        lastX = ch.position.x
                        onChange(valueAt(ch.position.x, thumb)); ch.consume(); kick()
                    }
                    down = false; press.target = 1f; stretch.target = 0f; kick()
                    onFinished?.invoke()
                }
            },
        contentAlignment = Alignment.CenterStart
    ) {
        Box(Modifier.matchParentSize().drawWithContent {
            val t = 22.dp.toPx(); val h = 4.dp.toPx()
            val y = size.height / 2 - h / 2
            val x = t / 2 + (size.width - t) * pct
            drawRoundRect(c.muted.copy(alpha = .4f), Offset(t / 2, y), Size(size.width - t, h), androidx.compose.ui.geometry.CornerRadius(h, h))
            drawRoundRect(c.accent, Offset(t / 2, y), Size(x - t / 2, h), androidx.compose.ui.geometry.CornerRadius(h, h))
        })
        val density = LocalDensity.current
        Box(
            Modifier.offset { IntOffset(((width - 22.dp.toPx()) * pct).roundToInt(), 0) }.size(22.dp)
                .graphicsLayer { scaleX = ks; scaleY = ky; shadowElevation = 3.dp.toPx(); shape = CircleShape; clip = true }
                .background(Brush.verticalGradient(listOf(Color.White.copy(alpha = .9f), Color.White.copy(alpha = .5f).compositeOver(c.text.copy(alpha = .35f)))))
                .drawWithContent {
                    drawRect(Brush.radialGradient(0f to Color.White.copy(alpha = fl), .58f to Color.Transparent, center = Offset(size.width * .32f, size.height * .28f), radius = size.width * .7f))
                    drawCircle(Color.White, radius = size.width / 2 - .5.dp.toPx(), style = Stroke(1.dp.toPx()), alpha = .9f)
                }
        )
    }
}

private fun Modifier.fillMaxWidthSafe() = this.then(Modifier.fillMaxWidth())
