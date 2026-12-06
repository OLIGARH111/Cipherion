package io.cipherion.app.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.ColorFilter
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import io.cipherion.app.MainActivity
import io.cipherion.app.R
import io.cipherion.app.data.Chat
import io.cipherion.app.data.visibleLast
import io.cipherion.app.ui.Passcode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * Виджеты рабочего стола. Приложение складывает краткий снимок списка чатов в настройки (без ключей
 * и без расшифровки на стороне виджета), виджеты рисуют его. При включённом код-пароле текст сообщений
 * не показывается — только названия чатов и счётчики.
 */
object Widgets {
    private const val PREFS = "widgets"
    data class Row(val id: String, val title: String, val text: String, val unread: Int, val muted: Boolean, val time: Long)

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun snapshot(chats: List<Chat>, hideText: Boolean): String {
        val rows = chats.filter { it.unread > 0 }.ifEmpty { chats }.take(12)
        return JSONObject()
            .put("total", chats.filter { !it.muted }.sumOf { it.unread })
            .put("hasUnread", chats.any { it.unread > 0 })
            .put("chats", JSONArray(rows.map { c ->
                JSONObject().put("id", c.id).put("title", c.title).put("unread", c.unread).put("muted", c.muted)
                    .put("time", c.last?.created ?: c.created)
                    .put("text", if (hideText) (if (c.unread > 0) "Новое сообщение" else "") else c.visibleLast(io.cipherion.app.CipherionApp.repo.messages.value[c.id])?.let { m ->
                        (if (c.kind != "direct" && m.author != null) m.author.name + ": " else "") + m.preview
                    }.orEmpty().replace('\n', ' ').take(120))
            })).toString()
    }

    fun read(context: Context): Pair<Int, List<Row>>? {
        val raw = prefs(context).getString("snapshot", null) ?: return null
        return runCatching {
            val o = JSONObject(raw); val a = o.getJSONArray("chats")
            o.getInt("total") to (0 until a.length()).map { a.getJSONObject(it) }.map {
                Row(it.getString("id"), it.getString("title"), it.optString("text"), it.optInt("unread"), it.optBoolean("muted"), it.optLong("time"))
            }
        }.getOrNull()
    }

    private fun placed(context: Context): Boolean {
        val m = AppWidgetManager.getInstance(context) ?: return false
        return listOf(ChatsWidgetReceiver::class.java, BadgeWidgetReceiver::class.java).any { m.getAppWidgetIds(ComponentName(context, it)).isNotEmpty() }
    }

    /** Следить за списком чатов и обновлять виджеты не чаще раза в 1,5 секунды. */
    @OptIn(FlowPreview::class)
    fun start(context: Context, chats: Flow<List<Chat>>) {
        val app = context.applicationContext
        CoroutineScope(SupervisorJob() + Dispatchers.Default).launch {
            chats.debounce(1500).map { snapshot(it, Passcode.enabled(app)) }.distinctUntilChanged().collect { s ->
                prefs(app).edit().putString("snapshot", s).apply()
                if (placed(app)) runCatching { ChatsWidget().updateAll(app); BadgeWidget().updateAll(app) }
            }
        }
    }

    fun clear(context: Context) { prefs(context).edit().clear().apply() }

    internal fun open(context: Context, chat: String? = null) = Intent(context, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        .apply { if (chat != null) { putExtra("chat", chat); data = android.net.Uri.parse("cipherion-widget://chat/$chat") } }
}

private val Text = ColorProvider(Color.White)
private val Muted = ColorProvider(Color(0xB3FFFFFF))
private val Accent = ColorProvider(Color(0xFF5FD6A4))
private val Dark = ColorProvider(Color(0xFF0E1613))

private fun time(ms: Long): String {
    if (ms <= 0) return ""
    val now = java.util.Calendar.getInstance(); val c = java.util.Calendar.getInstance().apply { timeInMillis = ms }
    val same = now.get(java.util.Calendar.YEAR) == c.get(java.util.Calendar.YEAR) && now.get(java.util.Calendar.DAY_OF_YEAR) == c.get(java.util.Calendar.DAY_OF_YEAR)
    return java.text.SimpleDateFormat(if (same) "HH:mm" else "d MMM", java.util.Locale("ru")).format(c.time)
}

class ChatsWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val data = Widgets.read(context)
        provideContent { ChatsContent(context, data) }
    }
}

@Composable
private fun ChatsContent(context: Context, data: Pair<Int, List<Widgets.Row>>?) {
    Column(GlanceModifier.fillMaxSize().background(ImageProvider(R.drawable.widget_bg)).padding(12.dp)) {
        Row(GlanceModifier.fillMaxWidth().padding(bottom = 6.dp).clickable(actionStartActivity(Widgets.open(context))), verticalAlignment = Alignment.CenterVertically) {
            Image(ImageProvider(R.drawable.ic_notification), "Cipherion", GlanceModifier.size(18.dp), colorFilter = ColorFilter.tint(Accent))
            Text("Cipherion", GlanceModifier.defaultWeight().padding(start = 6.dp), style = TextStyle(color = Text, fontSize = 15.sp, fontWeight = FontWeight.Bold))
            val total = data?.first ?: 0
            if (total > 0) Text(if (total > 999) "999+" else "$total", GlanceModifier.background(ImageProvider(R.drawable.widget_badge)).padding(horizontal = 8.dp, vertical = 2.dp),
                style = TextStyle(color = Dark, fontSize = 12.sp, fontWeight = FontWeight.Bold))
        }
        val rows = data?.second.orEmpty()
        if (data == null || rows.isEmpty()) Box(GlanceModifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(if (data == null) "Откройте Cipherion, чтобы увидеть чаты" else "Нет чатов", style = TextStyle(color = Muted, fontSize = 13.sp))
        } else LazyColumn(GlanceModifier.fillMaxSize()) {
            items(rows, itemId = { it.id.hashCode().toLong() }) { r -> ChatRow(context, r) }
        }
    }
}

@Composable
private fun ChatRow(context: Context, r: Widgets.Row) {
    Row(GlanceModifier.fillMaxWidth().padding(vertical = 5.dp).clickable(actionStartActivity(Widgets.open(context, r.id))), verticalAlignment = Alignment.CenterVertically) {
        Box(GlanceModifier.size(36.dp).background(ImageProvider(R.drawable.widget_avatar)), contentAlignment = Alignment.Center) {
            Text(r.title.trim().take(1).uppercase().ifEmpty { "•" }, style = TextStyle(color = Accent, fontSize = 15.sp, fontWeight = FontWeight.Bold))
        }
        Column(GlanceModifier.defaultWeight().padding(start = 10.dp, end = 6.dp)) {
            Text(r.title, maxLines = 1, style = TextStyle(color = Text, fontSize = 14.sp, fontWeight = FontWeight.Medium))
            if (r.text.isNotBlank()) Text(r.text, maxLines = 1, style = TextStyle(color = Muted, fontSize = 12.sp))
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(time(r.time), style = TextStyle(color = Muted, fontSize = 11.sp))
            if (r.unread > 0) {
                Spacer(GlanceModifier.height(3.dp))
                Text(if (r.unread > 99) "99+" else "${r.unread}", GlanceModifier.background(ImageProvider(R.drawable.widget_badge)).padding(horizontal = 6.dp, vertical = 1.dp),
                    style = TextStyle(color = if (r.muted) Muted else Dark, fontSize = 11.sp, fontWeight = FontWeight.Bold))
            }
        }
    }
}

class BadgeWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val total = Widgets.read(context)?.first ?: 0
        provideContent {
            Box(GlanceModifier.fillMaxSize().background(ImageProvider(R.drawable.widget_bg)).clickable(actionStartActivity(Widgets.open(context))), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Image(ImageProvider(R.drawable.ic_notification), "Cipherion", GlanceModifier.size(22.dp), colorFilter = ColorFilter.tint(Accent))
                    Spacer(GlanceModifier.height(2.dp))
                    Text(if (total > 999) "999+" else "$total", style = TextStyle(color = if (total > 0) Text else Muted, fontSize = 16.sp, fontWeight = FontWeight.Bold))
                }
            }
        }
    }
}

class ChatsWidgetReceiver : GlanceAppWidgetReceiver() { override val glanceAppWidget: GlanceAppWidget = ChatsWidget() }
class BadgeWidgetReceiver : GlanceAppWidgetReceiver() { override val glanceAppWidget: GlanceAppWidget = BadgeWidget() }

