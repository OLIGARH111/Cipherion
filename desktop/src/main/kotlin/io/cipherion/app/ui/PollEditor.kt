package io.cipherion.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBackIos
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Circle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.schedulePoll
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * Новый опрос, викторина или чек-лист — основные поля окна «Новый опрос» и чек-листа с сайта
 * (public/polls.js, public/checklist.js), включая расширенные настройки: таймер, срок, комментарии и расписание.
 */
@Composable
fun PollEditor(chatId: String, onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var checklist by remember { mutableStateOf(false) }
    var question by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    val options = remember { mutableStateListOf("", "") }
    var anonymous by remember { mutableStateOf(true) }
    var multiple by remember { mutableStateOf(false) }
    var quiz by remember { mutableStateOf(false) }
    var correct by remember { mutableIntStateOf(0) }
    var explanation by remember { mutableStateOf("") }
    var othersAdd by remember { mutableStateOf(true) }
    var othersCheck by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var change by remember { mutableStateOf(true) }
    var showCount by remember { mutableStateOf(true) }
    var showPercent by remember { mutableStateOf(true) }
    var shuffle by remember { mutableStateOf(false) }
    var comments by remember { mutableStateOf(false) }
    var notify by remember { mutableStateOf(false) }
    var forward by remember { mutableStateOf(true) }
    var newMembers by remember { mutableStateOf(true) }
    var results by remember { mutableStateOf("always") }
    var points by remember { mutableStateOf("1") }
    var timer by remember { mutableStateOf("0") }
    var ends by remember { mutableStateOf<Long?>(null) }
    var due by remember { mutableStateOf<Long?>(null) }
    var scheduledList by remember { mutableStateOf(false) }
    BackHandler(onBack = onClose)

    val max = if (checklist) 50 else 20
    val filled = options.map { it.trim() }.filter { it.isNotEmpty() }
    val problem = when {
        question.isBlank() -> if (checklist) "Введите название чек-листа" else "Введите вопрос"
        checklist && filled.isEmpty() -> "Добавьте хотя бы один пункт"
        !checklist && filled.size < 2 -> "Нужно минимум 2 варианта"
        !checklist && filled.toSet().size != filled.size -> "Варианты не должны повторяться"
        !checklist && quiz && options.getOrNull(correct)?.isBlank() != false -> "Отметьте правильный ответ"
        !checklist && (timer.toIntOrNull() ?: -1) !in 0..3600 -> "Таймер — от 0 до 3600 секунд"
        !checklist && quiz && (points.toIntOrNull() ?: 0) !in 1..100 -> "Баллы — от 1 до 100"
        ends != null && ends!! <= System.currentTimeMillis() -> "Срок завершения уже прошёл"
        due != null && ends != null && ends!! <= due!! -> "Опрос должен завершиться после публикации"
        else -> null
    }

    fun submit() {
        if (problem != null || busy) return
        busy = true
        val poll = JSONObject()
        if (checklist) poll.put("checklist", true).put("options", JSONArray(filled)).put("othersAdd", othersAdd).put("othersCheck", othersCheck)
        else {
            // Правильный ответ считается по непустым вариантам — в том порядке, в каком они уйдут на сервер.
            val correctIndex = options.take(correct + 1).count { it.isNotBlank() } - 1
            poll.put("options", JSONArray(filled)).put("description", description.trim()).put("anonymous", anonymous)
                .put("multiple", multiple && !quiz).put("quiz", quiz).put("change", change && !quiz).put("results", results)
                .put("showCount", showCount).put("showPercent", showPercent).put("forward", forward).put("newMembers", newMembers)
                .put("shuffle", shuffle).put("comments", comments).put("notify", notify).put("timer", timer.toIntOrNull() ?: 0)
            ends?.let { poll.put("ends", it) }
            if (quiz) poll.put("correct", correctIndex).put("explanation", explanation.trim()).put("points", points.toIntOrNull() ?: 1)
        }
        scope.launch {
            runCatching { val d = due; if (d != null && !checklist) repo.schedulePoll(chatId, question.trim(), poll, d) else repo.createPoll(chatId, question.trim(), poll) }
                .onSuccess { onClose() }
                .onFailure { toastText(context, humanError(it)); busy = false }
        }
    }

    Column(Modifier.fillMaxSize().ambient(c).statusBarsPadding().navigationBarsPadding().imePadding()) {
        Row(Modifier.padding(8.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(48.dp).glass(CircleShape, c).clickable(onClick = onClose), contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBackIos, "Назад", tint = c.text, modifier = Modifier.padding(start = 6.dp).size(20.dp))
            }
            Text(if (checklist) "Новый чек-лист" else if (quiz) "Новая викторина" else "Новый опрос", color = c.text, fontSize = 20.sp, fontWeight = FontWeight(650), modifier = Modifier.padding(start = 14.dp).weight(1f))
            Box(Modifier.heightIn(min = 40.dp).clip(RoundedCornerShape(50)).background(if (problem == null) c.accent else c.text.copy(alpha = .08f))
                .clickable(enabled = problem == null && !busy) { submit() }.padding(horizontal = 18.dp, vertical = 10.dp), contentAlignment = Alignment.Center) {
                if (busy) CircularProgressIndicator(color = c.onAccent, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                else Text("Создать", color = if (problem == null) c.onAccent else c.muted, fontWeight = FontWeight.SemiBold)
            }
        }
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 4.dp)) {
            Row(Modifier.fillMaxWidth().glass(RoundedCornerShape(50), c, shadow = false).padding(4.dp)) {
                listOf(false to "Опрос", true to "Чек-лист").forEach { (value, label) ->
                    Box(Modifier.weight(1f).clip(RoundedCornerShape(50)).background(if (checklist == value) c.accent.copy(alpha = .22f) else c.bg.copy(alpha = 0f))
                        .clickable { checklist = value; if (!value && options.size > 20) options.removeRange(20, options.size) }.padding(vertical = 9.dp), contentAlignment = Alignment.Center) {
                        Text(label, color = if (checklist == value) c.accent else c.muted, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    }
                }
            }
            Section(if (checklist) "Название" else "Вопрос") { Input(question, { question = it.take(300) }, if (checklist) "Например, «Купить к празднику»" else "Задайте вопрос") }
            if (!checklist) Section("Описание") { Input(description, { description = it.take(1000) }, "Необязательно", single = false) }
            Section(if (checklist) "Пункты" else "Варианты ответа") {
                options.forEachIndexed { i, value ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (!checklist && quiz) Icon(if (correct == i) Icons.Filled.CheckCircle else Icons.Outlined.Circle, "Правильный ответ",
                            tint = if (correct == i) c.accent else c.muted, modifier = Modifier.padding(end = 8.dp).size(22.dp).clip(CircleShape).clickable { correct = i })
                        Box(Modifier.weight(1f)) { Input(value, { options[i] = it.take(150) }, if (checklist) "Пункт ${i + 1}" else "Вариант ${i + 1}") }
                        if (options.size > (if (checklist) 1 else 2)) Icon(Icons.Outlined.Close, "Удалить", tint = c.muted,
                            modifier = Modifier.padding(start = 6.dp).size(28.dp).clip(CircleShape).clickable { options.removeAt(i); if (correct >= options.size) correct = options.size - 1 }.padding(4.dp))
                    }
                }
                if (options.size < max) Row(Modifier.padding(top = 4.dp).clip(RoundedCornerShape(12.dp)).clickable { options.add("") }.padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Add, null, tint = c.accent, modifier = Modifier.size(20.dp))
                    Text(if (checklist) "Пункт" else "Вариант", color = c.accent, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 6.dp))
                }
            }
            Column(Modifier.padding(top = 14.dp).fillMaxWidth().glass(RoundedCornerShape(20.dp), c, shadow = false).padding(vertical = 4.dp)) {
                if (checklist) {
                    Toggle("Другие могут добавлять пункты", othersAdd) { othersAdd = it }
                    Toggle("Другие могут отмечать пункты", othersCheck) { othersCheck = it }
                } else {
                    Toggle("Анонимный", anonymous) { anonymous = it }
                    Toggle("Несколько ответов", multiple && !quiz, enabled = !quiz) { multiple = it }
                    Toggle("Викторина", quiz, hint = "Один правильный ответ, изменить его нельзя") { quiz = it }
                }
            }
            if (!checklist && quiz) Section("Объяснение") { Input(explanation, { explanation = it.take(1000) }, "Показывается после ответа", single = false) }
            if (!checklist) {
                Column(Modifier.padding(top = 14.dp).fillMaxWidth().glass(RoundedCornerShape(20.dp), c, shadow = false).padding(vertical = 4.dp)) {
                    Toggle("Разрешить менять ответ", change && !quiz, enabled = !quiz) { change = it }
                    Toggle("Число голосов", showCount) { showCount = it }
                    Toggle("Проценты", showPercent) { showPercent = it }
                    Toggle("Перемешивать варианты", shuffle) { shuffle = it }
                    Toggle("Комментарии", comments) { comments = it }
                    Toggle("Уведомлять об ответах", notify) { notify = it }
                    Toggle("Разрешить пересылку", forward) { forward = it }
                    Toggle("Разрешить новым участникам", newMembers) { newMembers = it }
                }
                Section("Показать результаты") {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("always" to "Сразу", "voted" to "После голосования", "closed" to "После завершения").forEach { (k, t) -> Chip(t, results == k) { results = k } }
                    }
                }
                Section("Викторина и сроки") {
                    if (quiz) Input(points, { points = it.filter(Char::isDigit).take(3) }, "Баллы за правильный ответ")
                    Text("Таймер ответа, сек. (0 — без таймера)", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp, bottom = 4.dp))
                    Input(timer, { timer = it.filter(Char::isDigit).take(4) }, "0")
                    DateRow("Завершить", ends, { pickDateTime(context) { ends = it } }) { ends = null }
                    DateRow("Опубликовать позже", due, { pickDateTime(context) { due = it } }) { due = null }
                    if (due != null) Text("Запланированный опрос хранится на сервере до публикации без сквозного шифрования, как на сайте.", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
                }
                Text("Мои запланированные опросы", color = c.accent, fontWeight = FontWeight.SemiBold, fontSize = 14.sp,
                    modifier = Modifier.padding(top = 12.dp).clip(RoundedCornerShape(12.dp)).clickable { scheduledList = true }.padding(8.dp))
            }
            problem?.let { Text(it, color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 12.dp, start = 6.dp, bottom = 24.dp)) }
            Spacer(Modifier.height(24.dp))
        }
    }
    if (scheduledList) ScheduledPollsDialog { scheduledList = false }
}

@Composable
private fun DateRow(label: String, value: Long?, onPick: () -> Unit, onClear: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.padding(top = 8.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .06f)).clickable(onClick = onPick).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = c.text, fontSize = 15.sp, modifier = Modifier.weight(1f))
        Text(value?.let { java.text.SimpleDateFormat("d MMM, HH:mm", java.util.Locale("ru")).format(java.util.Date(it)) } ?: "Не задано", color = if (value != null) c.accent else c.muted, fontSize = 14.sp)
        if (value != null) Icon(Icons.Outlined.Close, "Сбросить", tint = c.muted, modifier = Modifier.padding(start = 6.dp).size(26.dp).clip(CircleShape).clickable(onClick = onClear).padding(4.dp))
    }
}

/** Выбор даты и времени — окно Windows вместо datetime-local на сайте. */
fun pickDateTime(context: android.content.Context, onPick: (Long) -> Unit) {
    javax.swing.SwingUtilities.invokeLater {
        val now = java.util.Date()
        val model = javax.swing.SpinnerDateModel(java.util.Date(now.time + 3600_000), now, null, java.util.Calendar.MINUTE)
        val spinner = javax.swing.JSpinner(model).apply { editor = javax.swing.JSpinner.DateEditor(this, "dd.MM.yyyy HH:mm") }
        val ok = javax.swing.JOptionPane.showConfirmDialog(androidx.activity.result.contract.FileDialogs.owner, spinner, "Дата и время", javax.swing.JOptionPane.OK_CANCEL_OPTION, javax.swing.JOptionPane.PLAIN_MESSAGE)
        if (ok == javax.swing.JOptionPane.OK_OPTION) onPick((spinner.value as java.util.Date).time)
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    val c = LocalCipher.current
    Text(title, color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(start = 6.dp, top = 14.dp, bottom = 6.dp))
    content()
}

@Composable
private fun Input(value: String, onChange: (String) -> Unit, placeholder: String, single: Boolean = true) {
    val c = LocalCipher.current
    val shape = RoundedCornerShape(14.dp)
    Box(Modifier.fillMaxWidth().heightIn(min = 46.dp).clip(shape).background(c.text.copy(alpha = .06f)).border(1.dp, c.line, shape).padding(horizontal = 14.dp, vertical = 12.dp)) {
        if (value.isEmpty()) Text(placeholder, color = c.muted, fontSize = 15.sp)
        BasicTextField(value, onChange, singleLine = single, maxLines = if (single) 1 else 5, textStyle = TextStyle(color = c.text, fontSize = 15.sp), cursorBrush = SolidColor(c.accent), modifier = Modifier.fillMaxWidth())
    }
}

@Composable
private fun Toggle(label: String, value: Boolean, enabled: Boolean = true, hint: String? = null, onChange: (Boolean) -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().clickable(enabled = enabled) { onChange(!value) }.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween) {
        Column(Modifier.weight(1f)) {
            Text(label, color = if (enabled) c.text else c.muted, fontSize = 15.sp)
            hint?.let { Text(it, color = c.muted, fontSize = 12.sp) }
        }
        Switch(value, onChange, enabled = enabled, colors = SwitchDefaults.colors(checkedThumbColor = c.onAccent, checkedTrackColor = c.accent, uncheckedTrackColor = c.text.copy(alpha = .1f), uncheckedBorderColor = c.line))
    }
}
