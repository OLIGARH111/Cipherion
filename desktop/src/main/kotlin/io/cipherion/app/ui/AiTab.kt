package io.cipherion.app.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Computer
import androidx.compose.material.icons.outlined.DeleteSweep
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Psychology
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Repository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/** Реплика в окне AI. [note] — пометка под ответом («Остановлено.», текст ошибки). */
private class AiLine(val role: String, text: String, note: String? = null) {
    var text by mutableStateOf(text)
    var note by mutableStateOf(note)
    var action by mutableStateOf<JSONObject?>(null)
}

/** Строка журнала команд компьютеру. */
private class PcRow(val cmd: String?, reply: String?) { var reply by mutableStateOf(reply) }

private val Views = listOf("home" to "Главная", "chat" to "Чат", "pc" to "Компьютер", "memory" to "Память", "settings" to "Настройки")
private val ViewIcons = mapOf("home" to Icons.Outlined.Home, "chat" to Icons.Outlined.ChatBubbleOutline, "pc" to Icons.Outlined.Computer, "memory" to Icons.Outlined.Psychology, "settings" to Icons.Outlined.Settings)
private val Status = mapOf("idle" to "Ожидание", "thinking" to "Думаю", "responding" to "Отвечаю", "executing" to "Выполняю на ПК", "error" to "Ошибка")
private val Quick = listOf("Браузер" to "открой браузер", "YouTube" to "открой YouTube", "Telegram" to "открой телеграм", "Discord" to "открой дискорд", "Spotify" to "открой спотифай",
    "Steam" to "открой стим", "Проводник" to "открой проводник", "Загрузки" to "открой загрузки", "Блокнот" to "открой блокнот", "Калькулятор" to "открой калькулятор",
    "Диспетчер задач" to "открой диспетчер задач", "Что на экране?" to "что сейчас на экране?", "⏯ Пауза / Play" to "пауза", "⏭ Следующий трек" to "следующий трек",
    "Свернуть все окна" to "сверни все окна", "Заблокировать ПК" to "заблокируй компьютер")
private val Months = listOf("января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря")
private val Weekdays = listOf("воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота")

private fun greeting(h: Int) = when (h) { in 5..11 -> "Доброе утро"; in 12..17 -> "Добрый день"; in 18..22 -> "Добрый вечер"; else -> "Доброй ночи" }
private fun pcText(body: String) = body.replace(Regex("^💻 [^:]+:\\s*"), "")

/**
 * Вкладка «AI» — приложение Cypher с сайта (public/cypher-ui.js): «Главная» с карточками
 * «Компьютер / Модель / Память», «Чат» (ответ потоком из /api/ai/chat), «Компьютер» (команды
 * Cypher на ПК), «Память» и «Настройки». Без анимированного шара — неподвижный значок, чтобы
 * не нагружать телефон.
 */
@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
fun AiTab(onOpenChat: (String) -> Unit = {}) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val chats by repo.chats.collectAsState()
    val settings by repo.settings.collectAsState()
    var view by rememberSaveable { mutableStateOf("home") }
    var config by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val lines = remember { mutableStateListOf<AiLine>() }
    val pcLog = remember { mutableStateListOf<PcRow>() }
    var links by remember { mutableStateOf<List<Repository.PcLink>>(emptyList()) }
    var memory by remember { mutableStateOf(JSONArray()) }
    var pcTarget by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf("idle") }
    var job by remember { mutableStateOf<Job?>(null) }
    var text by remember { mutableStateOf("") }
    var context0 by remember { mutableStateOf<String?>(null) }
    var pickContext by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }
    var confirmContext by remember { mutableStateOf<String?>(null) }
    var danger by remember { mutableStateOf<String?>(null) }
    var linking by remember { mutableStateOf(false) }
    var settingsOpen by remember { mutableStateOf(false) }
    var tick by remember { mutableIntStateOf(0) }
    val list = rememberLazyListState()

    suspend fun load() {
        error = null
        runCatching {
            val cfg = repo.api.obj("/ai/config")
            val rows = (repo.api.call("/ai/history") as? JSONArray ?: JSONArray()).let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
            // splitHistory(): команды компьютеру — в журнал «Компьютер», остальное — в чат.
            lines.clear(); pcLog.clear()
            val pc = mutableListOf<JSONObject>()
            var i = 0
            while (i < rows.size) {
                val m = rows[i]
                if (m.optString("scope") == "pc") { pc += m; i++; continue }
                if (m.optString("role") == "user" && m.optString("body").startsWith("💻 ")) {
                    pc += m
                    val next = rows.getOrNull(i + 1)
                    if (next != null && next.optString("role") == "assistant" && next.optString("scope").isEmpty()) { pc += next; i++ }
                    i++; continue
                }
                lines += AiLine(m.optString("role"), m.optString("body")); i++
            }
            var j = 0
            while (j < pc.size) {
                val m = pc[j]
                if (m.optString("role") != "user") { pcLog.add(0, PcRow(null, m.optString("body"))); j++; continue }
                val next = pc.getOrNull(j + 1)
                if (next != null && next.optString("role") == "assistant") { pcLog.add(0, PcRow(pcText(m.optString("body")), next.optString("body"))); j += 2 }
                else { pcLog.add(0, PcRow(pcText(m.optString("body")), null)); j++ }
            }
            links = runCatching { repo.cypherLinks() }.getOrDefault(emptyList())
            if (pcTarget == null || links.none { it.id == pcTarget }) pcTarget = (links.firstOrNull { it.online } ?: links.firstOrNull())?.id
            memory = runCatching { repo.api.call("/ai/memory") as? JSONArray }.getOrNull() ?: JSONArray()
            config = cfg
        }.onFailure { error = humanError(it) }
    }
    LaunchedEffect(tick) { load() }
    LaunchedEffect(lines.size, lines.lastOrNull()?.text?.length) { if (lines.isNotEmpty() && view == "chat") list.scrollToItem(lines.size - 1) }

    val cfg = config
    val ai = cfg?.optJSONObject("settings") ?: settings.optJSONObject("ai") ?: JSONObject()
    val configured = cfg?.optBoolean("configured") == true
    val persona = ai.optString("assistant") != "cipherion"
    val name = if (persona) "Cypher" else "Cipherion AI"

    fun ask(q0: String, chat: String?) {
        val q = q0.trim(); if (q.isEmpty() || job != null) return
        text = ""; view = "chat"
        lines += AiLine("user", q)
        val reply = AiLine("assistant", ""); lines += reply
        status = "thinking"
        job = scope.launch {
            try { repo.aiAsk(q, chat, onAction = { reply.action = it }) { if (status != "responding") status = "responding"; reply.text += it }; status = "idle" }
            catch (e: CancellationException) { reply.note = "Остановлено."; status = "idle"; throw e }
            catch (e: Exception) { reply.note = humanError(e); status = "error" }
            finally { job = null; if (status != "error") status = "idle" }
        }
    }
    fun send() {
        val ctx = context0
        when {
            ctx != null && ctx.startsWith("pc:") -> { pcTarget = ctx.removePrefix("pc:"); view = "pc"; val t = text; text = ""; runCommand(t, pcTarget, links, pcLog, { job }, { job = it }, { status = it }, scope) }
            ctx != null -> confirmContext = ctx
            else -> ask(text, null)
        }
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().imePadding()) {
            // Шапка: «Cypher · web», статус и «Остановить» — как .cy-top на сайте.
            Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 24.dp, end = 18.dp, top = 22.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(name, color = c.text, fontSize = 28.sp, fontWeight = FontWeight(560), letterSpacing = (-0.6).sp)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(7.dp).clip(CircleShape).background(when (status) { "idle" -> c.accent; "error" -> c.danger; else -> c.text }))
                        Text((Status[status] ?: "Ожидание") + (if (configured) " · " + ai.optString("model").ifBlank { cfg?.optJSONArray("models")?.optString(0).orEmpty() } else ""),
                            color = c.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 6.dp))
                    }
                }
                if (job != null) Box(Modifier.height(36.dp).glass(RoundedCornerShape(18.dp), c).clickable { job?.cancel() }.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                    Row(verticalAlignment = Alignment.CenterVertically) { Icon(Icons.Outlined.Stop, null, tint = c.text, modifier = Modifier.size(16.dp)); Text(" Остановить", color = c.text, fontSize = 13.sp) }
                } else if (view == "chat" && lines.isNotEmpty()) Box(Modifier.size(42.dp).glass(CircleShape, c).clickable { confirmClear = true }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.DeleteSweep, "Очистить", tint = c.text, modifier = Modifier.size(21.dp))
                }
            }
            // Разделы (.cy-nav).
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Views.forEach { (id, label) ->
                    val on = view == id
                    Row(Modifier.clip(RoundedCornerShape(50)).background(if (on) c.accent else c.text.copy(alpha = .07f)).clickable { view = id }.padding(horizontal = 13.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(ViewIcons.getValue(id), null, tint = if (on) c.onAccent else c.text, modifier = Modifier.size(16.dp))
                        Text(label, color = if (on) c.onAccent else c.text, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(start = 6.dp))
                    }
                }
            }
            when {
                cfg == null && error == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp) }
                cfg == null -> Notice("Нет связи", error ?: "", "Повторить") { tick++ }
                view == "home" -> HomeView(configured, ai, cfg, links, pcLog.firstOrNull { it.cmd != null }?.cmd, memory, status, go = { view = it }) { cmd -> view = "pc"; runCommand(cmd, pcTarget, links, pcLog, { job }, { job = it }, { status = it }, scope) }
                view == "chat" -> when {
                    !configured -> Notice("Модель не подключена", "Администратор сервера ещё не подключил AI-модель. Компьютером можно управлять во вкладке «Компьютер».", "К компьютеру") { view = "pc" }
                    !ai.optBoolean("enabled") -> Notice("AI выключен", "При запросе ваш вопрос передаётся AI-провайдеру, которого указал администратор. Доступ к чатам, контактам и файлам по умолчанию выключен. Отправка сообщений всегда остаётся за вами.", "Включить AI") {
                        scope.launch { runCatching { repo.aiEnable(ai) }.onFailure { toastText(context, humanError(it)) }; tick++ }
                    }
                    else -> {
                        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 2.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (lines.isEmpty()) item {
                                Column(Modifier.fillMaxWidth().padding(top = 50.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                    Orb(72)
                                    Text("Начните разговор. $name запоминает историю этого чата.", color = c.muted, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 18.dp, start = 24.dp, end = 24.dp))
                                    FlowRow(Modifier.padding(top = 16.dp, start = 12.dp, end = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        listOf("Пересказать переписку", "Что я пропустил?", "Написать сообщение", "Перевести текст").forEach { t -> Chip(t) { text = "$t: " } }
                                    }
                                }
                            }
                            itemsIndexed(lines) { i, line ->
                                val mine = line.role == "user"
                                Column(Modifier.fillMaxWidth(), horizontalAlignment = if (mine) Alignment.End else Alignment.Start) {
                                    Text(if (mine) "Вы" else name, color = c.muted, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                                    val shape = RoundedCornerShape(18.dp)
                                    val bubble = if (mine) Modifier.clip(shape).background(Brush.verticalGradient(listOf(c.outTop, c.outBottom))).border(1.dp, c.outLine, shape)
                                        else Modifier.glass(shape, c, shadow = false)
                                    Box(Modifier.widthIn(max = 320.dp).then(bubble).combinedClickable(onClick = {}, onLongClick = { copy(context, line.text) }).padding(horizontal = 13.dp, vertical = 9.dp)) {
                                        if (line.text.isEmpty() && line.note == null && job != null && i == lines.lastIndex) Text("…", color = c.muted, fontSize = 15.sp)
                                        else Text(line.text, color = if (mine) c.outText else c.text, fontSize = 15.sp, lineHeight = 21.sp)
                                    }
                                    line.action?.let { a -> AiActionButton(a, onOpenChat) }
                                    line.note?.let { Text(it, color = if (it == "Остановлено.") c.muted else c.danger, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp)) }
                                }
                            }
                        }
                        val ctxLabel = context0?.let { k -> if (k.startsWith("pc:")) "💻 " + (links.firstOrNull { "pc:" + it.id == k }?.device ?: "Компьютер") else chats.firstOrNull { it.id == k }?.title } ?: "Только вопрос, без чатов"
                        Row(Modifier.padding(start = 14.dp, end = 14.dp).clip(RoundedCornerShape(50)).background(c.text.copy(alpha = .06f)).clickable { pickContext = true }.padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.Tune, null, tint = c.muted, modifier = Modifier.size(14.dp))
                            Text("Контекст: $ctxLabel", color = c.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 6.dp))
                        }
                        Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 100.dp, top = 6.dp), verticalAlignment = Alignment.Bottom) {
                            Box(Modifier.weight(1f).heightIn(min = 48.dp).glass(RoundedCornerShape(24.dp), c).padding(horizontal = 18.dp, vertical = 13.dp)) {
                                if (text.isEmpty()) Text("Напишите сообщение…", color = c.muted, fontSize = 16.sp)
                                BasicTextField(text, { if (it.length <= 8000) text = it }, textStyle = TextStyle(color = c.text, fontSize = 16.sp), cursorBrush = SolidColor(c.accent), maxLines = 6, modifier = Modifier.fillMaxWidth())
                            }
                            val busy = job != null
                            Box(Modifier.padding(start = 8.dp).size(48.dp).clip(CircleShape).background(if (busy || text.isNotBlank()) c.accent else c.text.copy(alpha = .08f))
                                .clickable { if (busy) job?.cancel() else send() }, contentAlignment = Alignment.Center) {
                                Icon(if (busy) Icons.Outlined.Stop else Icons.AutoMirrored.Filled.Send, if (busy) "Остановить" else "Отправить",
                                    tint = if (busy || text.isNotBlank()) c.onAccent else c.muted, modifier = Modifier.size(22.dp))
                            }
                        }
                    }
                }
                view == "pc" -> PcView(links, pcTarget, pcLog, busy = job != null, onTarget = { pcTarget = it }, onLink = { linking = true },
                    onUnlink = { id -> scope.launch { runCatching { repo.api.call("/cypher/links", "DELETE", JSONObject().put("id", id)) }.onSuccess { toastText(context, "Компьютер отключён"); tick++ }.onFailure { toastText(context, humanError(it)) } } }) { cmd, isDanger ->
                    if (isDanger) danger = cmd else runCommand(cmd, pcTarget, links, pcLog, { job }, { job = it }, { status = it }, scope)
                }
                view == "memory" -> MemoryView(ai, memory, name, onToggle = { on ->
                    scope.launch { runCatching { repo.updateSettings { st -> st.put("ai", (st.optJSONObject("ai") ?: JSONObject()).put("memory", on).put("personalization", on)) } }.onFailure { toastText(context, humanError(it)) }; tick++ }
                }, onAdd = { body ->
                    scope.launch { runCatching { repo.api.call("/ai/memory", "POST", JSONObject().put("body", body)) }.onFailure { toastText(context, humanError(it)) }; tick++ }
                }) { id -> scope.launch { runCatching { repo.api.call("/ai/memory", "DELETE", JSONObject().put("id", id)) }.onFailure { toastText(context, humanError(it)) }; tick++ } }
                else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 110.dp)) {
                    Hint("Разрешения AI, характер ассистента и подключённые компьютеры.")
                    Spacer(Modifier.height(10.dp))
                    Group {
                        Column(Modifier.padding(16.dp)) {
                            Text("Сейчас: $name" + if (configured) " · модель " + ai.optString("model").ifBlank { cfg.optJSONArray("models")?.optString(0).orEmpty() } else " · модель на сервере не подключена", color = c.text, fontSize = 14.sp)
                        }
                        RowDivider()
                        NavRow("Разрешения, память и характер", detail = "Доступ к чатам, модель, стиль ответа") { settingsOpen = true }
                    }
                    Caption("Cypher на компьютере")
                    Group {
                        links.forEachIndexed { i, l ->
                            if (i > 0) RowDivider()
                            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(l.device, color = c.text, fontSize = 15.sp)
                                    Text(if (l.online) "в сети" else "был в сети " + listTime(l.lastSeen), color = if (l.online) c.accent else c.muted, fontSize = 12.sp)
                                }
                                Chip("Командовать") { pcTarget = l.id; view = "pc" }
                            }
                        }
                        if (links.isNotEmpty()) RowDivider()
                        NavRow("Подключить по коду", detail = "Код с экрана Cypher для Windows") { linking = true }
                    }
                    Hint("Cypher для Windows получит управление компьютером из этого раздела, уведомления о новых сообщениях (текст — только без сквозного шифрования) и общую память AI.")
                }
            }
        }
        if (settingsOpen) Box(Modifier.zIndex(5f)) { AiSettingsPage { settingsOpen = false; tick++ } }
    }

    if (confirmClear) AlertDialog(onDismissRequest = { confirmClear = false }, containerColor = MenuBg,
        title = { Text("Очистить историю?", color = c.text) },
        text = { Text("История чата с $name будет удалена.", color = c.muted) },
        confirmButton = { TextButton({ confirmClear = false; scope.launch { runCatching { repo.aiClear(); lines.clear() }.onFailure { toastText(context, humanError(it)) } } }) { Text("Очистить", color = c.danger) } },
        dismissButton = { TextButton({ confirmClear = false }) { Text("Отмена", color = c.muted) } })
    confirmContext?.let { ctx ->
        AlertDialog(onDismissRequest = { confirmContext = null }, containerColor = MenuBg,
            title = { Text("Передать сообщения чата?", color = c.text) },
            text = { Text("Разрешённые сообщения выбранного чата будут переданы AI-провайдеру для этого запроса.", color = c.muted) },
            confirmButton = { TextButton({ confirmContext = null; ask(text, ctx) }) { Text("Передать", color = c.accent) } },
            dismissButton = { TextButton({ confirmContext = null }) { Text("Отмена", color = c.muted) } })
    }
    danger?.let { cmd ->
        val pc = links.firstOrNull { it.id == pcTarget } ?: links.firstOrNull()
        AlertDialog(onDismissRequest = { danger = null }, containerColor = MenuBg,
            title = { Text("«$cmd» на компьютере «${pc?.device ?: ""}»?", color = c.text) },
            confirmButton = { TextButton({ danger = null; runCommand("$cmd. Подтверждаю.", pcTarget, links, pcLog, { job }, { job = it }, { status = it }, scope, shown = cmd) }) { Text("Выполнить", color = c.danger) } },
            dismissButton = { TextButton({ danger = null }) { Text("Отмена", color = c.muted) } })
    }
    if (pickContext) AlertDialog(onDismissRequest = { pickContext = false }, containerColor = MenuBg,
        title = { Text("Контекст", color = c.text) },
        text = {
            Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
                RadioRow("Только вопрос, без чатов", context0 == null) { context0 = null; pickContext = false }
                if (links.isNotEmpty()) Caption("Cypher на компьютере — выполнить на ПК")
                links.forEach { l -> RadioRow("💻 " + l.device + if (l.online) "" else " · не в сети", context0 == "pc:" + l.id) { context0 = "pc:" + l.id; pickContext = false } }
                Caption("Чаты (разрешённые в настройках AI)")
                chats.forEach { ch -> RadioRow(ch.title, context0 == ch.id) { context0 = ch.id; pickContext = false } }
            }
        }, confirmButton = {})
    if (linking) LinkPcDialog(onDismiss = { linking = false }) { linking = false; tick++ }
}

/** Команда компьютеру: строка в журнале, затем ответ Cypher (command() в cypher-ui.js). */
private fun runCommand(text: String, target: String?, links: List<Repository.PcLink>, log: MutableList<PcRow>, job: () -> Job?, setJob: (Job?) -> Unit,
                       setStatus: (String) -> Unit, scope: kotlinx.coroutines.CoroutineScope, shown: String = text) {
    val pc = links.firstOrNull { it.id == target } ?: links.firstOrNull() ?: return
    if (text.isBlank() || job() != null) return
    val row = PcRow(shown, "Отправлено…"); log.add(0, row)
    setStatus("executing")
    setJob(scope.launch {
        try { row.reply = CipherionApp.repo.runOnPc(pc.id, text) { row.reply = it } }
        catch (e: CancellationException) { row.reply = "Остановлено."; throw e }
        catch (e: Exception) { row.reply = humanError(e) }
        finally { setJob(null); setStatus("idle") }
    })
}

@Composable
private fun AiActionButton(a: JSONObject, onOpenChat: (String) -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val label = when (a.optString("action")) { "draft" -> "Скопировать черновик и открыть чат"; "open_chat" -> "Открыть чат"; "calls" -> "Показать звонки"; else -> "Открыть настройки" }
    Text(label, color = c.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 6.dp).clip(RoundedCornerShape(50)).background(c.accent.copy(alpha = .12f)).clickable {
        when (a.optString("action")) {
            "open_chat" -> a.optString("chat").takeIf { it.isNotBlank() }?.let(onOpenChat)
            "draft" -> { copy(context, a.optString("text")); a.optString("chat").takeIf { it.isNotBlank() }?.let(onOpenChat) }
            "calls" -> toastText(context, "Откройте «Звонки» в нижнем меню")
            else -> toastText(context, "Откройте «Настройки» в нижнем меню")
        }
    }.padding(horizontal = 12.dp, vertical = 7.dp))
}

/** «Главная» (homeView): дата, приветствие, неподвижный значок вместо шара и три карточки-кольца. */
@Composable
private fun HomeView(configured: Boolean, ai: JSONObject, cfg: JSONObject, links: List<Repository.PcLink>, last: String?, memory: JSONArray, status: String, go: (String) -> Unit, repeat: (String) -> Unit) {
    val c = LocalCipher.current
    val now = Calendar.getInstance()
    val pc = links.firstOrNull { it.online } ?: links.firstOrNull()
    val sub = if (configured) "Вопросы — во вкладке «Чат»." else if (links.isNotEmpty()) "Модель не подключена. Компьютером можно управлять во вкладке рядом." else "Модель не подключена. Подключите компьютер в «Настройках»."
    val lastMem = if (memory.length() > 0) memory.optJSONObject(0)?.optString("body") else null
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 110.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text("${Weekdays[now.get(Calendar.DAY_OF_WEEK) - 1]}, ${now.get(Calendar.DAY_OF_MONTH)} ${Months[now.get(Calendar.MONTH)]}".uppercase(), color = c.muted, fontSize = 11.sp, letterSpacing = 1.2.sp, modifier = Modifier.padding(top = 6.dp))
        Text(greeting(now.get(Calendar.HOUR_OF_DAY)), color = c.text, fontSize = 30.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
        Text(sub, color = c.muted, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
        Box(Modifier.padding(vertical = 22.dp)) { Orb(120) }
        Text((Status[status] ?: "").uppercase(), color = c.accent, fontSize = 11.sp, letterSpacing = 2.sp)
        Spacer(Modifier.height(18.dp))
        RingCard("Компьютер", pc?.device ?: "Не подключён", if (pc != null) (last ?: if (pc.online) "в сети" else "не в сети") else "Настройки → подключить", if (pc == null) 0f else if (pc.online) 1f else .3f) { go("pc") }
        val model = if (configured) ai.optString("model").ifBlank { cfg.optJSONArray("models")?.optString(0)?.ifBlank { null } ?: "Подключена" } else "Не подключена"
        RingCard("Модель", model, if (configured) "открыть чат" else "не подключена", if (configured) 1f else 0f) { go("chat") }
        RingCard("Память", lastMem?.take(42) ?: if (ai.optBoolean("memory")) "Пусто" else "Выключена", if (lastMem != null) "открыть" else "добавить", minOf(1f, memory.length() * .08f)) { go("memory") }
        if (last != null && pc != null) Box(Modifier.padding(top = 12.dp)) { Chip("Повторить: $last") { repeat(last) } }
    }
}

/** Карточка с кольцом (ring() на сайте) — рисуется один раз, без анимации. */
@Composable
private fun RingCard(label: String, value: String, detail: String, pct: Float, onClick: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.padding(top = 10.dp).fillMaxWidth().glass(RoundedCornerShape(18.dp), c, shadow = false).clickable(onClick = onClick).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
        Canvas(Modifier.size(52.dp)) {
            val stroke = 5.dp.toPx()
            val inset = stroke / 2
            drawArc(c.accent.copy(alpha = .14f), 0f, 360f, false, topLeft = Offset(inset, inset), size = Size(size.width - stroke, size.height - stroke), style = Stroke(stroke))
            drawArc(c.accent, -90f, 360f * pct.coerceIn(0f, 1f), false, topLeft = Offset(inset, inset), size = Size(size.width - stroke, size.height - stroke), style = Stroke(stroke, cap = StrokeCap.Round))
        }
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(label.uppercase(), color = c.muted, fontSize = 10.5.sp, letterSpacing = 1.sp)
            Text(value, color = c.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(detail, color = c.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** «Управление ПК» (pcView). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PcView(links: List<Repository.PcLink>, target: String?, log: List<PcRow>, busy: Boolean, onTarget: (String) -> Unit, onLink: () -> Unit, onUnlink: (String) -> Unit, run: (String, Boolean) -> Unit) {
    val c = LocalCipher.current
    var command by remember { mutableStateOf("") }
    var volume by remember { mutableFloatStateOf(50f) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 110.dp)) {
        if (links.isEmpty()) {
            Hint("Подключите Cypher на компьютере и управляйте им отсюда: программы, звук, музыка, окна.")
            Caption("Как подключить")
            Group {
                listOf("1. Установите Cypher для Windows (на сайте: Настройки → «Cypher для Windows»).", "2. В Cypher нажмите «Войти через Cipherion» или вкладку «Cipherion» → «Подключить».", "3. Нажмите кнопку ниже и введите код с экрана компьютера.")
                    .forEach { Text(it, color = c.text, fontSize = 14.sp, lineHeight = 20.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) }
            }
            PrimaryButton("Подключить по коду", onClick = onLink)
            return@Column
        }
        val pc = links.firstOrNull { it.id == target } ?: links.first()
        Hint("Команды выполняет Cypher на компьютере. Опасные действия он сначала подтвердит.")
        if (links.size > 1) Row(Modifier.padding(top = 10.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            links.forEach { l -> Chip("💻 " + l.device, l.id == pc.id) { onTarget(l.id) } }
        }
        Caption(pc.device + " · " + if (pc.online) "в сети" else "не в сети")
        Group {
            Row(Modifier.padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Chip("🔇 Без звука") { run("выключи звук", false) }
                LiquidSlider(volume, { volume = it }, valueRange = 0f..100f, steps = 19, onValueChangeFinished = { run("громкость " + volume.toInt(), false) },
                    colors = SliderDefaults.colors(thumbColor = c.accent, activeTrackColor = c.accent, inactiveTrackColor = c.text.copy(alpha = .12f)), modifier = Modifier.weight(1f).padding(horizontal = 8.dp))
                Text("${volume.toInt()}%", color = c.muted, fontSize = 12.sp, modifier = Modifier.width(38.dp))
            }
        }
        Caption("Быстрый запуск")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { Quick.forEach { (label, cmd) -> Chip(label) { run(cmd, false) } } }
        Caption("Команда для компьютера")
        InputField(null, command, { if (it.length <= 500) command = it }, "телеграм, фотошоп, загрузки… или любая просьба")
        PrimaryButton(if (busy) "Выполняется…" else "Выполнить", enabled = !busy && command.isNotBlank()) { run(command.trim(), false); command = "" }
        Caption("Питание")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Chip("Сон") { run("переведи компьютер в спящий режим", false) }
            Chip("Перезагрузка") { run("перезагрузи компьютер", true) }
            Chip("Выключение") { run("выключи компьютер", true) }
        }
        Caption("Ответы компьютера")
        Group {
            if (log.isEmpty()) Hint("Здесь появятся ответы Cypher.")
            log.take(40).forEachIndexed { i, r ->
                if (i > 0) RowDivider()
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 9.dp)) {
                    r.cmd?.let { Text(it, color = c.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold) }
                    Text(r.reply ?: "Ждёт ответа…", color = c.muted, fontSize = 13.sp, lineHeight = 18.sp)
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Group { NavRow("Отключить «${pc.device}»", danger = true) { onUnlink(pc.id) } }
    }
}

/** «Память» (memoryView). */
@Composable
private fun MemoryView(ai: JSONObject, memory: JSONArray, name: String, onToggle: (Boolean) -> Unit, onAdd: (String) -> Unit, onForget: (String) -> Unit) {
    val c = LocalCipher.current
    val on = ai.optBoolean("memory")
    var add by remember { mutableStateOf("") }
    var q by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 110.dp)) {
        Hint("Долговременная память $name. Общая с Cypher на компьютере, если он подключён.")
        Spacer(Modifier.height(10.dp))
        Group { ToggleRow("Помнить и использовать в ответах", on, "Один выключатель: что запомнили, можно сказать в ответе.") { onToggle(it) } }
        if (on) {
            Caption("Новая запись")
            InputField(null, add, { if (it.length <= 2000) add = it }, "Например: день рождения мамы — 12 марта")
            PrimaryButton("Запомнить", enabled = add.isNotBlank()) { onAdd(add.trim()); add = "" }
        } else Hint("Пока выключено, новые записи не сохраняются и в ответы не попадают.")
        Caption("Что помнит $name")
        InputField(null, q, { q = it }, "Поиск по памяти")
        Spacer(Modifier.height(8.dp))
        val rows = (0 until memory.length()).map { memory.getJSONObject(it) }.filter { q.isBlank() || it.optString("body").contains(q.trim(), ignoreCase = true) }
        Group {
            if (rows.isEmpty()) Hint(if (memory.length() == 0) "Память пуста. Скажите «Сайфер, запомни, что…» или добавьте запись выше." else "Ничего не найдено.")
            rows.forEachIndexed { i, m ->
                if (i > 0) RowDivider()
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(m.optString("body"), color = c.text, fontSize = 14.sp, lineHeight = 19.sp)
                        if (m.optLong("used") > 0) Text("всплывала " + dayLabel(m.optLong("used")) + ", " + time(m.optLong("used")), color = c.muted, fontSize = 11.5.sp)
                    }
                    Chip("Забыть") { onForget(m.optString("id")) }
                }
            }
        }
    }
}

/** approveCypher(): код с экрана компьютера → проверка → подтверждение. */
@Composable
private fun LinkPcDialog(onDismiss: () -> Unit, onDone: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var device by remember { mutableStateOf<String?>(null) }
    val normal = code.uppercase().filter { it.isLetterOrDigit() }.let { if (it.length == 8) it.take(4) + "-" + it.drop(4) else "" }
    AlertDialog(onDismissRequest = onDismiss, containerColor = MenuBg,
        title = { Text(if (device == null) "Подключить Cypher" else "Подключить Cypher?", color = c.text) },
        text = {
            if (device == null) Column {
                Text("В Cypher на компьютере нажмите «Войти через Cipherion» или «Подключить» в настройках — появится код.", color = c.muted, fontSize = 13.sp)
                InputField("Код с экрана компьютера", code, { if (it.length <= 9) code = it.uppercase() }, "ABCD-EFGH")
            } else Column {
                Text("Компьютер «$device» просит подключить Cypher к вашему аккаунту. Подтверждайте, только если код $normal сейчас показан на вашем компьютере.", color = c.text, fontSize = 14.sp)
                Text("Cypher получит: управление компьютером из раздела AI, уведомления о новых сообщениях (текст — только без сквозного шифрования), общую память AI и вход через этот аккаунт.", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
            }
        },
        confirmButton = {
            TextButton({
                scope.launch {
                    runCatching {
                        if (device == null) device = repo.api.obj("/cypher/link/info?code=" + java.net.URLEncoder.encode(normal, "UTF-8")).optString("device").ifBlank { "Компьютер" }
                        else { repo.api.call("/cypher/link/approve", "POST", JSONObject().put("code", normal)); toastText(context, "Cypher подключён"); onDone() }
                    }.onFailure { toastText(context, humanError(it)) }
                }
            }, enabled = normal.isNotEmpty()) { Text(if (device == null) "Продолжить" else "Подключить", color = c.accent) }
        },
        dismissButton = {
            TextButton({
                if (device != null) scope.launch { runCatching { repo.api.call("/cypher/link/approve", "POST", JSONObject().put("code", normal).put("approve", false)) }; toastText(context, "Подключение отклонено") }
                onDismiss()
            }) { Text(if (device == null) "Отмена" else "Отклонить", color = c.muted) }
        })
}

/** Неподвижный значок ассистента вместо анимированного шара сайта: рисуется один раз. */
@Composable
private fun Orb(size: Int) {
    val c = LocalCipher.current
    Box(Modifier.size(size.dp).clip(CircleShape).background(Brush.radialGradient(listOf(c.accent.copy(alpha = .55f), c.accent.copy(alpha = .08f)))).border(1.dp, c.accent.copy(alpha = .35f), CircleShape), contentAlignment = Alignment.Center) {
        Icon(Icons.Outlined.AutoAwesome, null, tint = c.text, modifier = Modifier.size((size * .4f).dp))
    }
}

@Composable
private fun Notice(title: String, text: String, action: String?, onAction: () -> Unit) {
    val c = LocalCipher.current
    Column(Modifier.fillMaxWidth().padding(24.dp).glass(RoundedCornerShape(20.dp), c).padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Orb(64)
        Text(title, color = c.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 14.dp))
        Text(text, color = c.muted, fontSize = 14.sp, textAlign = TextAlign.Center, lineHeight = 20.sp, modifier = Modifier.padding(top = 8.dp))
        if (action != null) GlassAction(Icons.Outlined.AutoAwesome, action, onClick = onAction)
    }
}

private fun copy(context: Context, text: String) {
    if (text.isEmpty()) return
    (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Cipherion AI", text))
    toastText(context, "Скопировано")
}

