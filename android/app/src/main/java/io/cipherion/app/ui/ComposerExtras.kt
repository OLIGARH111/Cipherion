package io.cipherion.app.ui

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.data.scheduled
import io.cipherion.app.data.cancelScheduled
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Geo
import io.cipherion.app.data.RewriteActions
import io.cipherion.app.data.aiRewrite
import io.cipherion.app.data.sendLiveLocation
import io.cipherion.app.data.stopLiveLocation
import io.cipherion.app.data.updateLiveLocation
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.Calendar
import java.util.concurrent.ConcurrentHashMap

fun commentsLabel(n: Int) = "$n " + when { n % 10 == 1 && n % 100 != 11 -> "комментарий"; n % 10 in 2..4 && n % 100 !in 12..14 -> "комментария"; else -> "комментариев" }

/** Панель форматирования над полем ввода, пока выделен текст (как в compose-tools.js). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FormatBar(onWrap: (String) -> Unit) {
    val c = LocalCipher.current
    FlowRow(Modifier.padding(bottom = 6.dp).fillMaxWidth().glass(RoundedCornerShape(18.dp), c, shadow = false).padding(8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        listOf("Ж" to "**", "К" to "__", "З̶" to "~~", "</>" to "`", "Спойлер" to "||").forEach { (label, mark) -> Chip(label) { onWrap(mark) } }
    }
}

/** Отложенная отправка (social.js → /scheduled, требуется VIP): от 10 секунд до 30 дней. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScheduleDialog(onClose: () -> Unit, onPick: (Long) -> Unit) {
    val c = LocalCipher.current
    fun at(days: Int, hour: Int) = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, days); set(Calendar.HOUR_OF_DAY, hour); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0) }.timeInMillis
    val now = System.currentTimeMillis()
    val choices = listOf("Через 30 минут" to now + 30 * 60_000, "Через 1 час" to now + 3_600_000, "Через 3 часа" to now + 3 * 3_600_000,
        "Сегодня в 20:00" to at(0, 20), "Завтра в 9:00" to at(1, 9), "Завтра в 18:00" to at(1, 18), "Через неделю" to now + 7 * 86_400_000L).filter { it.second > now + 60_000 }
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, title = { Text("Отправить позже", color = c.text) },
        text = {
            Column {
                Text("Сообщение уйдёт с сервера в выбранное время, даже если телефон выключен. Доступно с Cipherion VIP.", color = c.muted, fontSize = 13.sp)
                FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    choices.forEach { (label, due) -> Chip(label) { onPick(due) } }
                }
            }
        },
        confirmButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } })
}

/** AI в поле ввода (composer-ai.js → /ai/rewrite). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RewriteDialog(text: String, onClose: () -> Unit, onApply: (String) -> Unit) {
    val c = LocalCipher.current
    val scope = rememberCoroutineScope()
    var result by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var language by remember { mutableStateOf("Английский") }
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, title = { Text("Переписать с AI", color = c.text) },
        text = {
            Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState())) {
                if (text.isBlank()) Text("Сначала напишите текст сообщения.", color = c.muted)
                else {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        RewriteActions.forEach { (key, label) ->
                            Chip(label) {
                                if (busy) return@Chip
                                busy = true; error = null
                                scope.launch {
                                    runCatching { CipherionApp.repo.aiRewrite(text, key, if (key == "translate") language else null) }
                                        .onSuccess { result = it }.onFailure { error = humanError(it) }
                                    busy = false
                                }
                            }
                        }
                    }
                    Text("Язык перевода", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 10.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("Английский", "Русский", "Немецкий", "Испанский", "Французский", "Китайский").forEach { l -> Chip(l, language == l) { language = l } }
                    }
                    if (busy) Row(Modifier.padding(top = 12.dp)) { CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp) }
                    error?.let { Text(it, color = c.danger, modifier = Modifier.padding(top = 10.dp)) }
                    result?.let { Text(it, color = c.text, fontSize = 15.sp, modifier = Modifier.padding(top = 12.dp).fillMaxWidth().glass(RoundedCornerShape(14.dp), c, shadow = false).padding(12.dp)) }
                }
            }
        },
        confirmButton = { TextButton({ result?.let(onApply) }, enabled = result != null) { Text("Заменить текст", color = c.accent, fontWeight = FontWeight.SemiBold) } },
        dismissButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } })
}

/** Трансляция геопозиции: точка обновляется раз в 30 секунд, пока процесс приложения жив. */
object LiveLocation {
    private val jobs = ConcurrentHashMap<String, Job>()

    fun start(context: Context, chat: String, seconds: Int) {
        val repo = CipherionApp.repo
        repo.scope.launch {
            val first = runCatching { Geo.current(context.applicationContext) }.getOrNull() ?: run { toastOnMain(context, "Не удалось определить геопозицию"); return@launch }
            val m = runCatching { repo.sendLiveLocation(chat, first.latitude, first.longitude, first.accuracy.toInt(), seconds) }
                .getOrElse { toastOnMain(context, humanError(it)); return@launch }
            val until = System.currentTimeMillis() + seconds * 1000L
            jobs[m.id] = repo.scope.launch {
                while (System.currentTimeMillis() < until) {
                    delay(30_000)
                    val p = runCatching { Geo.current(context.applicationContext) }.getOrNull() ?: continue
                    if (runCatching { repo.updateLiveLocation(m, p.latitude, p.longitude, p.accuracy.toInt()) }.isFailure) break
                }
                jobs.remove(m.id)
            }
        }
    }

    fun stop(message: String) {
        jobs.remove(message)?.cancel()
        CipherionApp.repo.scope.launch { runCatching { CipherionApp.repo.stopLiveLocation(message) } }
    }

    private fun toastOnMain(context: Context, text: String) = android.os.Handler(android.os.Looper.getMainLooper()).post { toastText(context, text) }
}

/** Отложенные сообщения этого чата (/api/scheduled): время и отмена. */
@Composable
fun ScheduledDialog(chat: String, onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = androidx.compose.ui.platform.LocalContext.current
    val repo = io.cipherion.app.CipherionApp.repo
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var list by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<List<org.json.JSONObject>?>(null) }
    var tick by androidx.compose.runtime.remember { androidx.compose.runtime.mutableIntStateOf(0) }
    androidx.compose.runtime.LaunchedEffect(tick) {
        list = runCatching { repo.scheduled().filter { it.optString("chat_id") == chat && it.optString("status") == "pending" }.sortedBy { it.optLong("due") } }.getOrDefault(emptyList())
    }
    androidx.compose.material3.AlertDialog(onDismissRequest = onClose, containerColor = MenuBg,
        title = { androidx.compose.material3.Text("Отложенные сообщения", color = c.text) },
        text = {
            androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.verticalScroll(androidx.compose.foundation.rememberScrollState())) {
                val l = list
                when {
                    l == null -> androidx.compose.material3.Text("Загрузка…", color = c.muted)
                    l.isEmpty() -> androidx.compose.material3.Text("Нет запланированных сообщений. Удерживайте кнопку отправки и выберите «Отправить позже» (нужен VIP).", color = c.muted, fontSize = 13.sp)
                    else -> l.forEach { s ->
                        androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.padding(vertical = 6.dp)) {
                            androidx.compose.material3.Text(s.optString("body"), color = c.text, fontSize = 14.sp, maxLines = 4)
                            androidx.compose.foundation.layout.Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                                androidx.compose.material3.Text(java.text.SimpleDateFormat("d MMM, HH:mm", java.util.Locale("ru")).format(java.util.Date(s.optLong("due"))), color = c.muted, fontSize = 12.sp, modifier = androidx.compose.ui.Modifier.weight(1f))
                                androidx.compose.material3.TextButton({ scope.act(context, "Отменено") { repo.cancelScheduled(s.getString("id")); tick++ } }) { androidx.compose.material3.Text("Отменить", color = c.danger, fontSize = 13.sp) }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = { androidx.compose.material3.TextButton(onClose) { androidx.compose.material3.Text("Закрыть", color = c.muted) } })
}
