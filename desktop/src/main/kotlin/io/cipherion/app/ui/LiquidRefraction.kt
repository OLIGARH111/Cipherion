package io.cipherion.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.ceil

/**
 * Прозрачное «жидкое стекло», как Liquid Glass на iPhone: сквозь остров видно ленту без
 * размытия, а у краёв она преломляется — изгибается внутрь, как в толстой линзе, с лёгкой
 * радугой на кромке и бликом сверху. Делается шейдером Skia только по пикселям острова.
 */
@Stable
class Backdrop(internal val layer: GraphicsLayer) {
    internal var origin = Offset.Zero
    /** Растёт при каждой перерисовке ленты: острова читают его и перерисовываются вслед. */
    internal var version by mutableIntStateOf(0)
}

val LocalBackdrop = compositionLocalOf<Backdrop?> { null }

@Composable
fun rememberBackdrop(): Backdrop {
    val layer = rememberGraphicsLayer()
    return remember(layer) { Backdrop(layer) }
}

/** Источник для стекла: то, что под островами (лента сообщений). */
fun Modifier.backdropSource(b: Backdrop): Modifier = this
    .onGloballyPositioned { b.origin = it.positionInRoot() }
    .drawWithContent {
        b.layer.record { this@drawWithContent.drawContent() }
        drawLayer(b.layer)
        b.version++
    }

private val REFRACTION = org.jetbrains.skia.RuntimeEffect.makeForShader(
    """
    uniform shader content;
    uniform float2 size;     // размер острова
    uniform float pad;       // запас вокруг острова в записанном слое
    uniform float radius;
    uniform float bezel;     // ширина преломляющей кромки
    uniform float strength;  // насколько далеко кромка «заглядывает» наружу
    uniform float light;     // сила блика (на светлой теме меньше)

    float sdf(float2 p) {
        float2 h = size * 0.5;
        float2 q = abs(p - h) - (h - radius);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    }

    half4 main(float2 xy) {
        float2 p = xy - pad;
        float d = sdf(p);
        float2 g = float2(sdf(p + float2(1, 0)) - sdf(p - float2(1, 0)), sdf(p + float2(0, 1)) - sdf(p - float2(0, 1)));
        float gl = length(g);
        g = gl > 0.0001 ? g / gl : float2(0.0);
        float e = clamp(-d / bezel, 0.0, 1.0);
        float k = 1.0 - e;
        k = k * k * strength;
        // Кромка показывает то, что чуть снаружи, — как свет, согнутый толстым стеклом.
        half4 base = content.eval(xy + g * k);
        half r = content.eval(xy + g * k * 1.18).r;
        half b = content.eval(xy + g * k * 0.82).b;
        half4 col = half4(r, base.g, b, base.a);
        // Блик: светлая кромка сверху-слева и слабее снизу-справа.
        float rim = pow(1.0 - e, 3.0);
        float lit = max(0.0, dot(g, normalize(float2(-0.45, -0.9)))) + 0.35 * max(0.0, dot(g, normalize(float2(0.45, 0.9))));
        half s = half(rim * lit * light);
        col.rgb += s;
        col.a = max(col.a, s);
        return col;
    }
    """.trimIndent()
)

/**
 * Стекло острова. Рисует под содержимым острова преломлённую ленту.
 * Если источника нет (экраны без ленты) — возвращает null, и стекло остаётся обычным.
 */
internal fun Modifier.refraction(shape: androidx.compose.ui.graphics.Shape, light: Float): Modifier = composed {
    val b = LocalBackdrop.current ?: return@composed this
    val own = rememberGraphicsLayer()
    var at by remember { mutableStateOf(Offset.Zero) }
    val density = LocalDensity.current
    val bezel = with(density) { 14.dp.toPx() }
    val strength = with(density) { 12.dp.toPx() }
    val pad = ceil(strength * 1.3f)
    this.onGloballyPositioned { at = it.positionInRoot() }.drawBehind {
        b.version // перерисоваться вместе с лентой
        val w = size.width; val h = size.height
        if (w < 1f || h < 1f) return@drawBehind
        val builder = org.jetbrains.skia.RuntimeShaderBuilder(REFRACTION)
        builder.uniform("size", w, h)
        builder.uniform("pad", pad)
        val r = when (val o = shape.createOutline(size, layoutDirection, this)) {
            is androidx.compose.ui.graphics.Outline.Rounded -> o.roundRect.topLeftCornerRadius.x
            is androidx.compose.ui.graphics.Outline.Generic -> minOf(w, h) / 2
            else -> 0f
        }
        builder.uniform("radius", r.coerceAtMost(minOf(w, h) / 2))
        builder.uniform("bezel", bezel.coerceAtMost(minOf(w, h) / 2))
        builder.uniform("strength", strength)
        builder.uniform("light", light)
        own.renderEffect = org.jetbrains.skia.ImageFilter.makeRuntimeShader(builder, "content", null).asComposeRenderEffect()
        val rel = at - b.origin
        own.record(IntSize(ceil(w + pad * 2).toInt(), ceil(h + pad * 2).toInt())) {
            translate(pad - rel.x, pad - rel.y) { drawLayer(b.layer) }
        }
        translate(-pad, -pad) { drawLayer(own) }
    }
}
