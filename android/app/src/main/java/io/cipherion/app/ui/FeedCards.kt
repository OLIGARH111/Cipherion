package io.cipherion.app.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.Circle
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.GeoPoint
import io.cipherion.app.data.Message
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

/** Опрос и чек-лист: как pollCard (public/polls.js) и checklistCard на сайте. */
@Composable
fun PollCard(m: Message, mine: Boolean, width: Dp) {
    val c = LocalCipher.current
    val p = m.poll ?: return
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var busy by remember { mutableStateOf(false) }
    val meta = if (mine) c.metaOut else c.metaIn
    fun act(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch { runCatching { block() }.onFailure { toastText(context, humanError(it)) }; busy = false }
    }
    Column(Modifier.width(width).padding(top = 2.dp, bottom = 4.dp)) {
        if (m.body.isNotBlank()) Text(m.body, color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, lineHeight = 20.sp)
        if (p.description.isNotBlank()) Text(p.description, color = c.text.copy(alpha = .85f), fontSize = 14.sp, modifier = Modifier.padding(top = 2.dp))
        if (p.checklist) {
            p.options.forEachIndexed { i, text ->
                val done = p.done[i]
                Row(Modifier.fillMaxWidth().padding(top = 6.dp).clip(RoundedCornerShape(10.dp)).clickable(enabled = m.state == io.cipherion.app.data.SendState.SENT) { act { repo.toggleChecklist(m, i) } }.padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Icon(if (done != null) Icons.Filled.CheckCircle else Icons.Outlined.Circle, null, tint = if (done != null) c.accent else meta, modifier = Modifier.size(20.dp))
                    Column(Modifier.padding(start = 8.dp)) {
                        Text(text, color = if (done != null) c.muted else c.text, fontSize = 14.sp,
                            textDecoration = if (done != null) androidx.compose.ui.text.style.TextDecoration.LineThrough else null)
                        done?.let { Text(it, color = meta, fontSize = 11.sp) }
                    }
                }
            }
            return@Column
        }
        val kind = (if (p.quiz) "Викторина" else if (p.multiple) "Несколько ответов" else "Один ответ") + " · " + (if (p.anonymous) "Анонимно" else "Публично") + if (p.closed) " · Завершён" else ""
        Text(kind, color = meta, fontSize = 12.sp, modifier = Modifier.padding(top = 2.dp, bottom = 4.dp))
        if (p.ends > 0) Text("До " + SimpleDateFormat("d MMM HH:mm", Locale("ru")).format(Date(p.ends)), color = meta, fontSize = 12.sp)
        val total = p.votes
        val order = p.options.indices.let { idx -> if (p.shuffle) idx.sortedBy { hash(m.id + it) } else idx.toList() }
        order.forEach { i ->
            val n = p.counts[i] ?: 0
            val percent = if (total > 0) (n * 100f / total).roundToInt() else 0
            val chosen = i in p.mine
            val shape = RoundedCornerShape(12.dp)
            Box(Modifier.padding(top = 6.dp).fillMaxWidth().heightIn(min = 40.dp).clip(shape)
                .background(c.text.copy(alpha = .06f)).border(1.dp, if (chosen) c.accent.copy(alpha = .7f) else c.line, shape)
                .clickable(enabled = !p.closed && m.state == io.cipherion.app.data.SendState.SENT) { act { repo.vote(m, i) } }) {
                if (p.resultsVisible && percent > 0) Box(Modifier.matchParentSize().padding(end = 0.dp)) {
                    Box(Modifier.fillMaxHeight().fillMaxWidth(percent / 100f).background(c.accent.copy(alpha = if (chosen) .28f else .16f)))
                }
                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (chosen) Icon(Icons.Filled.CheckCircle, null, tint = c.accent, modifier = Modifier.padding(end = 6.dp).size(16.dp))
                    Text(p.options[i], color = c.text, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    if (p.resultsVisible) Text(listOfNotNull(if (p.showPercent) "$percent%" else null, if (p.showCount) "($n)" else null).joinToString(" "), color = meta, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        Text(if (p.total != null) "${p.total} " + voters(p.total) else "Результаты скрыты до голосования или завершения", color = meta, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
        if (p.correct != null && p.correct in p.options.indices) {
            Text("Правильный ответ: ${p.options[p.correct]}" + (p.score?.let { " · Баллы: $it" } ?: ""), color = c.text, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
            if (p.explanation.isNotBlank()) Text(p.explanation, color = c.text.copy(alpha = .85f), fontSize = 13.sp)
        }
        if (m.state == io.cipherion.app.data.SendState.SENT) {
            var details by remember { mutableStateOf(false) }
            Text("Подробности и статистика", color = c.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(top = 6.dp).clip(RoundedCornerShape(50)).background(c.accent.copy(alpha = .12f)).clickable { details = true }.padding(horizontal = 12.dp, vertical = 6.dp))
            if (details) PollDetailsDialog(m) { details = false }
        }
    }
}

private fun voters(n: Int): String {
    val m10 = n % 10; val m100 = n % 100
    return when { m10 == 1 && m100 != 11 -> "проголосовал"; else -> "проголосовали" }
}

/** Тот же порядок перемешивания, что hash() в public/polls.js (int32). */
private fun hash(s: String): Int { var h = 0; for (ch in s) h = h * 31 + ch.code; return h }

/** Геопозиция: карточка без сторонней карты; карта открывается только по нажатию (как на сайте). */
@Composable
fun LocationCard(m: Message, mine: Boolean, width: Dp) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val p = GeoPoint.parse(m.body)
    val meta = if (mine) c.metaOut else c.metaIn
    if (p == null) {
        Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.LocationOn, null, tint = meta, modifier = Modifier.size(20.dp))
            Text("Геопозиция недоступна", color = c.muted, fontSize = 14.sp, modifier = Modifier.padding(start = 8.dp))
        }
        return
    }
    val live = m.liveUntil > System.currentTimeMillis()
    val shape = RoundedCornerShape(14.dp)
    Column(Modifier.width(width).padding(top = 2.dp, bottom = 4.dp)) {
        Box(Modifier.fillMaxWidth().height(110.dp).clip(shape).background(c.accent.copy(alpha = .08f)).border(1.dp, c.line, shape)
            .clickable { openMap(context, p) }
            .drawBehind {
                val grid = 24.dp.toPx(); val line = c.text.copy(alpha = .12f)
                var x = 0f; while (x < size.width) { drawLine(line, Offset(x, 0f), Offset(x, size.height)); x += grid }
                var y = 0f; while (y < size.height) { drawLine(line, Offset(0f, y), Offset(size.width, y)); y += grid }
                val road = Path().apply { moveTo(-10f, size.height * .7f); cubicTo(size.width * .3f, size.height * .55f, size.width * .45f, size.height * .85f, size.width * .55f, size.height * .62f); cubicTo(size.width * .7f, size.height * .3f, size.width * .85f, size.height * .4f, size.width + 10f, size.height * .42f) }
                drawPath(road, c.text.copy(alpha = .25f), style = Stroke(4.dp.toPx()))
                if (live) drawCircle(c.accent.copy(alpha = .22f), 26.dp.toPx(), center)
            }, contentAlignment = Alignment.Center) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(c.accent), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.LocationOn, null, tint = c.onAccent, modifier = Modifier.size(20.dp))
            }
        }
        Text(if (live) "Геопозиция в реальном времени" else "Геопозиция", color = c.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 6.dp))
        val coords = "%.5f° %s, %.5f° %s".format(Locale.US, abs(p.lat), if (p.lat >= 0) "с. ш." else "ю. ш.", abs(p.lng), if (p.lng >= 0) "в. д." else "з. д.")
        Text(coords + if (p.acc > 0) " · ±${p.acc} м" else "", color = meta, fontSize = 12.sp)
        Text("Открыть в картах", color = c.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp).clickable { openMap(context, p) })
    }
}

private fun openMap(context: android.content.Context, p: GeoPoint) {
    val geo = Intent(Intent.ACTION_VIEW, Uri.parse("geo:${p.lat},${p.lng}?q=${p.lat},${p.lng}"))
    runCatching { context.startActivity(geo) }.onFailure {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}")))
    }
}

/** Стикер без пузыря, как .sent-sticker на сайте. */
@Composable
fun StickerContent(m: Message) {
    val s = m.sticker ?: return
    val api = CipherionApp.repo.api
    val url = if (s.path.startsWith("http")) s.path else api.origin + (if (s.path.startsWith("/")) s.path else "/" + s.path)
    val live = s.animatedSvg?.takeIf { motionOn() }
    if (live != null) AnimatedSvg(api.origin + live, Modifier.size(150.dp), poster = url)
    else AsyncImage(url, s.label ?: "Стикер", imageLoader = CipherionApp.images, contentScale = ContentScale.Fit, modifier = Modifier.size(150.dp))
}

/**
 * Анимированный SVG-стикер, как <img src=…svg> на сайте: CSS-анимация внутри SVG играет только
 * в браузерном движке. Пока WebView грузится — неподвижный кадр. Файл маленький и кэшируется WebView.
 */
@android.annotation.SuppressLint("SetJavaScriptEnabled")
@Composable
fun AnimatedSvg(src: String, modifier: Modifier, poster: String? = null) {
    var ready by androidx.compose.runtime.remember(src) { androidx.compose.runtime.mutableStateOf(false) }
    Box(modifier) {
        if (!ready && poster != null) AsyncImage(poster, null, imageLoader = CipherionApp.images, contentScale = ContentScale.Fit, modifier = Modifier.matchParentSize())
        androidx.compose.ui.viewinterop.AndroidView(factory = { ctx ->
            object : android.webkit.WebView(ctx) {
                // Касания не берём: долгое нажатие и свайп-ответ остаются у пузыря.
                override fun dispatchTouchEvent(event: android.view.MotionEvent?) = false
            }.apply {
                setBackgroundColor(android.graphics.Color.TRANSPARENT)
                isVerticalScrollBarEnabled = false; isHorizontalScrollBarEnabled = false
                settings.javaScriptEnabled = false
                settings.cacheMode = android.webkit.WebSettings.LOAD_CACHE_ELSE_NETWORK
                isClickable = false; isLongClickable = false; isFocusable = false
                webViewClient = object : android.webkit.WebViewClient() {
                    override fun onPageFinished(view: android.webkit.WebView?, url: String?) { ready = true }
                }
                val safe = src.replace("\"", "%22")
                loadDataWithBaseURL(CipherionApp.repo.api.origin + "/", "<html><body style=\"margin:0;background:transparent\"><img src=\"$safe\" style=\"width:100vw;height:100vh;object-fit:contain\"></body></html>", "text/html", "utf-8", null)
            }
        }, onRelease = { it.destroy() }, modifier = Modifier.matchParentSize().then(if (ready) Modifier else Modifier.size(1.dp)))
    }
}
