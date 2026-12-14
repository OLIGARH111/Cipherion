package io.cipherion.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Message
import io.cipherion.app.data.PollComment
import io.cipherion.app.data.ScheduledPoll
import io.cipherion.app.data.cancelScheduledPoll
import io.cipherion.app.data.pollAction
import io.cipherion.app.data.pollComments
import io.cipherion.app.data.pollDetails
import io.cipherion.app.data.scheduledPolls
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private fun stamp(t: Long) = SimpleDateFormat("d MMM, HH:mm", Locale("ru")).format(Date(t))

/** «Подробности и статистика» опроса (details() в public/polls.js): таймер, голоса, завершение, пересылка, комментарии. */
@Composable
fun PollDetailsDialog(m: Message, onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var info by remember { mutableStateOf<JSONObject?>(null) }
    var comments by remember { mutableStateOf<List<PollComment>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var draft by remember { mutableStateOf("") }
    var forwarding by remember { mutableStateOf(false) }
    suspend fun load() {
        runCatching { repo.pollDetails(m.id) }.onSuccess { p -> info = p; if (p.optBoolean("comments")) comments = runCatching { repo.pollComments(m.id) }.getOrDefault(emptyList()) }
            .onFailure { error = humanError(it) }
    }
    LaunchedEffect(m.id) { load() }
    val options = m.poll?.options.orEmpty()
    if (forwarding) { ForwardPicker(onClose = { forwarding = false }) { dest -> forwarding = false; scope.act(context, "Опрос отправлен") { repo.pollAction(m.id, "forward", JSONObject().put("chat", dest)); onClose() } }; return }
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg,
        title = { Text(m.body.ifBlank { "Опрос" }, color = c.text, fontSize = 18.sp) },
        text = {
            val p = info
            Column(Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState())) {
                if (p == null) { Text(error ?: "Загрузка…", color = c.muted); return@Column }
                val timer = p.optInt("timer")
                if (timer > 0) {
                    val deadline = p.optLong("deadline")
                    Text("На ответ: $timer сек." + if (deadline > 0) " · до " + SimpleDateFormat("HH:mm:ss", Locale("ru")).format(Date(deadline)) else "", color = c.text, fontSize = 14.sp)
                    if (deadline == 0L) PrimaryButton("Начать отвечать") { scope.act(context, "Таймер запущен") { repo.pollAction(m.id, "start"); load() } }
                }
                Text(if (p.optBoolean("anonymous")) "Имена участников анонимного опроса не раскрываются." else "Публичный опрос", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                p.optJSONArray("voters")?.let { a ->
                    for (i in 0 until a.length()) a.optJSONObject(i)?.let { v ->
                        val score = if (v.has("score")) " · ${v.optInt("score")} баллов" else ""
                        Text(v.optJSONObject("user")?.optString("name").orEmpty() + " — " + (options.getOrNull(v.optInt("choice")) ?: "") + score, color = c.text, fontSize = 14.sp, modifier = Modifier.padding(top = 4.dp))
                    }
                }
                val mine = m.userId == repo.me?.id
                if (!p.optBoolean("closed") && mine) TextButton({ scope.act(context, "Опрос завершён") { repo.pollAction(m.id, "close"); onClose() } }) { Text("Завершить опрос", color = c.danger) }
                if (p.optBoolean("forward", true) && !contentRestricted) TextButton({ forwarding = true }) { Text("Переслать как новый опрос", color = c.accent) }
                if (p.optBoolean("comments")) {
                    Text("Комментарии", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 10.dp))
                    if (comments.isEmpty()) Text("Пока нет комментариев", color = c.muted, fontSize = 13.sp)
                    comments.forEach { cm -> Text(cm.name + ": " + cm.body, color = c.text, fontSize = 14.sp, modifier = Modifier.padding(top = 4.dp)) }
                    InputField("Комментарий", draft, { draft = it.take(1000) })
                    PrimaryButton("Отправить", enabled = draft.isNotBlank()) { val body = draft.trim(); scope.act(context) { repo.pollAction(m.id, "comments", JSONObject().put("body", body)); draft = ""; load() } }
                }
            }
        },
        confirmButton = { TextButton(onClose) { Text("Закрыть", color = c.muted) } })
}

/** Выбор чата для пересылки опроса. */
@Composable
private fun ForwardPicker(onClose: () -> Unit, onPick: (String) -> Unit) {
    val c = LocalCipher.current
    val chats by CipherionApp.repo.chats.collectAsState()
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, title = { Text("Куда переслать?", color = c.text) },
        text = {
            Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
                chats.filter { !it.restricted }.forEach { ch ->
                    Text(ch.title, color = c.text, fontSize = 15.sp, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { onPick(ch.id) }.padding(12.dp))
                }
            }
        },
        confirmButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } })
}

/** «Мои запланированные опросы» с отменой. */
@Composable
fun ScheduledPollsDialog(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<ScheduledPoll>?>(null) }
    LaunchedEffect(Unit) { list = runCatching { repo.scheduledPolls() }.getOrDefault(emptyList()) }
    val status = mapOf("pending" to "ожидает", "sent" to "опубликован", "cancelled" to "отменён", "failed" to "не удалось")
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, title = { Text("Запланированные опросы", color = c.text) },
        text = {
            Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
                val l = list
                when {
                    l == null -> Text("Загрузка…", color = c.muted)
                    l.isEmpty() -> Text("Нет запланированных опросов", color = c.muted)
                    else -> l.forEach { s ->
                        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(s.question, color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Text(stamp(s.due) + " · " + (status[s.status] ?: s.status), color = c.muted, fontSize = 12.sp)
                            }
                            if (s.status == "pending") Chip("Отменить") { scope.act(context, "Отменено") { repo.cancelScheduledPoll(s.id); list = repo.scheduledPolls() } }
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClose) { Text("Закрыть", color = c.muted) } })
}
