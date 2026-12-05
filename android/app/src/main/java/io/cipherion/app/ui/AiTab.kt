package io.cipherion.app.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.DeleteSweep
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Repository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Реплика в окне AI. [note] — пометка под ответом («Остановлено.», текст ошибки). */
private class AiLine(val role: String, text: String, note: String? = null) {
    var text by mutableStateOf(text)
    var note by mutableStateOf(note)
}

/**
 * Вкладка «AI» — тот же чат с ассистентом, что на сайте (public/cypher-ui.js, вид «Чат»):
 * история из /api/ai/history, ответ потоком из /api/ai/chat, «Очистить», остановка ответа.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun AiTab() {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var config by remember { mutableStateOf<Repository.AiConfig?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val lines = remember { mutableStateListOf<AiLine>() }
    var text by remember { mutableStateOf("") }
    var job by remember { mutableStateOf<Job?>(null) }
    var confirmClear by remember { mutableStateOf(false) }
    val list = rememberLazyListState()

    suspend fun load() {
        error = null
        runCatching {
            val cfg = repo.aiConfig(); config = cfg
            if (cfg.configured && cfg.enabled) { lines.clear(); repo.aiHistory().forEach { lines += AiLine(it.role, it.text) } }
        }.onFailure { error = humanError(it) }
    }
    LaunchedEffect(Unit) { load() }
    LaunchedEffect(lines.size, lines.lastOrNull()?.text?.length) { if (lines.isNotEmpty()) list.scrollToItem(lines.size - 1) }

    fun ask() {
        val q = text.trim(); if (q.isEmpty() || job != null) return
        text = ""
        lines += AiLine("user", q)
        val reply = AiLine("assistant", ""); lines += reply
        job = scope.launch {
            try { repo.aiAsk(q) { reply.text += it } }
            catch (e: CancellationException) { reply.note = "Остановлено."; throw e }
            catch (e: Exception) { reply.note = humanError(e) }
            finally { job = null }
        }
    }

    val cfg = config
    val name = cfg?.name ?: "Cypher"
    Column(Modifier.fillMaxSize().imePadding()) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
            Box(Modifier.weight(1f)) { TabHeader(name, if (cfg?.model != null && cfg.configured) "AI-ассистент · ${cfg.model}" else "AI-ассистент") }
            if (cfg?.configured == true && cfg.enabled && lines.isNotEmpty()) {
                Box(Modifier.statusBarsPadding().padding(top = 26.dp, end = 18.dp).size(42.dp).glass(CircleShape, c).clickable { confirmClear = true }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.DeleteSweep, "Очистить", tint = c.text, modifier = Modifier.size(21.dp))
                }
            }
        }
        when {
            cfg == null && error == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp) }
            cfg == null -> Notice("Нет связи", error ?: "", "Повторить") { scope.launch { load() } }
            !cfg.configured -> Notice("Модель не подключена", "Администратор сервера ещё не подключил AI-модель. Когда она появится, ассистент заработает и здесь, и на сайте.", null) {}
            !cfg.enabled -> Notice("AI выключен", "При запросе ваш вопрос передаётся AI-провайдеру, которого указал администратор. Доступ к чатам, контактам и файлам настраивается на сайте и по умолчанию выключен. Отправка сообщений всегда остаётся за вами.", "Включить AI") {
                scope.launch { runCatching { repo.aiEnable(cfg.settings) }.onFailure { toastText(context, humanError(it)) }; load() }
            }
            else -> {
                LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 6.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (lines.isEmpty()) item {
                        Column(Modifier.fillMaxWidth().padding(top = 60.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Orb(72)
                            Text("Начните разговор. $name запоминает историю этого чата.", color = c.muted, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 18.dp, start = 24.dp, end = 24.dp))
                        }
                    }
                    itemsIndexed(lines) { i, line ->
                        val mine = line.role == "user"
                        Column(Modifier.fillMaxWidth(), horizontalAlignment = if (mine) Alignment.End else Alignment.Start) {
                            Text(if (mine) "Вы" else name, color = c.muted, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                            val shape = RoundedCornerShape(18.dp)
                            val bubble = if (mine) Modifier.clip(shape).background(Brush.verticalGradient(listOf(c.outTop, c.outBottom))).border(1.dp, c.outLine, shape)
                                else Modifier.glass(shape, c, shadow = false)
                            Box(Modifier.widthIn(max = 320.dp).then(bubble)
                                .combinedClickable(onClick = {}, onLongClick = { copy(context, line.text) })
                                .padding(horizontal = 13.dp, vertical = 9.dp)) {
                                if (line.text.isEmpty() && line.note == null && job != null && i == lines.lastIndex) Text("…", color = c.muted, fontSize = 15.sp)
                                else Text(line.text, color = c.text, fontSize = 15.sp, lineHeight = 21.sp)
                            }
                            line.note?.let { Text(it, color = if (it == "Остановлено.") c.muted else c.danger, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp)) }
                        }
                    }
                }
                Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 100.dp, top = 4.dp), verticalAlignment = Alignment.Bottom) {
                    Box(Modifier.weight(1f).heightIn(min = 48.dp).glass(RoundedCornerShape(24.dp), c).padding(horizontal = 18.dp, vertical = 13.dp)) {
                        if (text.isEmpty()) Text("Напишите сообщение…", color = c.muted, fontSize = 16.sp)
                        BasicTextField(text, { if (it.length <= 8000) text = it }, textStyle = TextStyle(color = c.text, fontSize = 16.sp), cursorBrush = SolidColor(c.accent), maxLines = 6, modifier = Modifier.fillMaxWidth())
                    }
                    val busy = job != null
                    Box(Modifier.padding(start = 8.dp).size(48.dp).clip(CircleShape).background(if (busy || text.isNotBlank()) c.accent else c.text.copy(alpha = .08f))
                        .clickable { if (busy) job?.cancel() else ask() }, contentAlignment = Alignment.Center) {
                        Icon(if (busy) Icons.Outlined.Stop else Icons.AutoMirrored.Filled.Send, if (busy) "Остановить" else "Отправить",
                            tint = if (busy || text.isNotBlank()) c.onAccent else c.muted, modifier = Modifier.size(22.dp))
                    }
                }
            }
        }
    }
    if (confirmClear) AlertDialog(onDismissRequest = { confirmClear = false }, containerColor = MenuBg,
        title = { Text("Очистить историю?", color = c.text) },
        text = { Text("История чата с $name будет удалена.", color = c.muted) },
        confirmButton = { TextButton({ confirmClear = false; scope.launch { runCatching { repo.aiClear(); lines.clear() }.onFailure { toastText(context, humanError(it)) } } }) { Text("Очистить", color = c.danger) } },
        dismissButton = { TextButton({ confirmClear = false }) { Text("Отмена", color = c.muted) } })
}

@Composable
private fun Orb(size: Int) {
    val c = LocalCipher.current
    Box(Modifier.size(size.dp).clip(CircleShape).background(Brush.radialGradient(listOf(c.accent.copy(alpha = .55f), c.accent.copy(alpha = .08f)))), contentAlignment = Alignment.Center) {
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
