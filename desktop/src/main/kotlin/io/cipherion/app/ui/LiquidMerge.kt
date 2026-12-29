package io.cipherion.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

/**
 * Жидкое слияние: стеклянные «острова» (шапка, поле ввода) и пузыри сообщений,
 * подойдя друг к другу ближе ~[REACH], стягиваются перемычкой, как две капли.
 *
 * Перемычка — «шейка» с вогнутыми боками между фигурами: чем ближе, тем шире и
 * плотнее, при касании становится почти прямой. Рисуется геометрией, без размытия,
 * поэтому ничего не стоит даже на слабых ноутбуках.
 */
@Stable
class GooField {
    internal val blobs = mutableStateMapOf<Any, Blob>()
    internal var origin by mutableStateOf(Offset.Zero)
}

internal data class Blob(val rect: Rect, val radius: Float, val island: Boolean)

val LocalGoo = compositionLocalOf<GooField?> { null }

private val REACH = 18.dp

/** Отмечает фигуру для слияния. [island] — стеклянный остров; иначе пузырь, который к нему тянется. */
fun Modifier.gooBlob(key: Any, radius: Dp, island: Boolean = false): Modifier = composed {
    val field = LocalGoo.current ?: return@composed this
    val r = with(LocalDensity.current) { radius.toPx() }
    DisposableEffect(field, key) { onDispose { field.blobs.remove(key) } }
    onGloballyPositioned { lc ->
        val b = lc.boundsInRoot()
        if (b.width < 1f || b.height < 1f) field.blobs.remove(key)
        else {
            val old = field.blobs[key]
            if (old == null || old.rect != b || old.radius != r) field.blobs[key] = Blob(b, r, island)
        }
    }
}

/** Слой перемычек. Кладётся под ленту сообщений и острова, во весь экран чата. */
@Composable
fun GooLayer(field: GooField, fill: Color, edge: Color, base: Color, modifier: Modifier = Modifier) {
    val density = LocalDensity.current
    val reach = with(density) { REACH.toPx() }
    val maxHalf = with(density) { 46.dp.toPx() }
    val minHalf = with(density) { 10.dp.toPx() }
    val line = with(density) { 1.dp.toPx() }
    Canvas(modifier.onGloballyPositioned { field.origin = it.positionInRoot() }) {
        val islands = field.blobs.values.filter { it.island }
        val bubbles = field.blobs.values.filter { !it.island }
        for (isl in islands) for (b in bubbles) {
            val above = b.rect.center.y < isl.rect.center.y
            val gap = if (above) isl.rect.top - b.rect.bottom else b.rect.top - isl.rect.bottom
            if (gap !in -1f..reach) continue
            // Общий отрезок по горизонтали, без скруглённых углов.
            val l = maxOf(b.rect.left + b.radius.coerceAtMost(b.rect.width / 2) * .6f, isl.rect.left + isl.radius * .6f)
            val r = minOf(b.rect.right - b.radius.coerceAtMost(b.rect.width / 2) * .6f, isl.rect.right - isl.radius * .6f)
            if (r - l < minHalf * 2) continue
            val t = (1f - gap.coerceAtLeast(0f) / reach).let { it * it * (3 - 2 * it) } // smoothstep: ближе — шире и плотнее
            val cx = b.rect.center.x.coerceIn(l + minHalf, r - minHalf)
            val half = (minHalf + (maxHalf - minHalf) * t).coerceAtMost(minOf(cx - l, r - cx) + minHalf)
            val waist = half * (.42f + .5f * t)
            // Концы заходят под фигуры на пару пикселей, чтобы не было шва.
            val y1 = (if (above) b.rect.bottom else isl.rect.bottom) - field.origin.y - 3f
            val y2 = (if (above) isl.rect.top else b.rect.top) - field.origin.y + 3f
            val x = cx - field.origin.x
            val ym = (y1 + y2) / 2
            val cl = x - (2 * waist - half) // контрольная точка: кривая проходит через талию
            val cr = x + (2 * waist - half)
            val path = androidx.compose.ui.graphics.Path().apply {
                moveTo(x - half, y1)
                quadraticTo(cl, ym, x - half, y2)
                lineTo(x + half, y2)
                quadraticTo(cr, ym, x + half, y1)
                close()
            }
            val a = t.coerceIn(0f, 1f)
            drawPath(path, base.copy(alpha = base.alpha * a * .9f))
            drawPath(path, fill.copy(alpha = fill.alpha * a))
            val sides = androidx.compose.ui.graphics.Path().apply {
                moveTo(x - half, y1 + 2f); quadraticTo(cl, ym, x - half, y2 - 2f)
                moveTo(x + half, y1 + 2f); quadraticTo(cr, ym, x + half, y2 - 2f)
            }
            drawPath(sides, edge.copy(alpha = edge.alpha * a), style = androidx.compose.ui.graphics.drawscope.Stroke(line))
        }
    }
}
