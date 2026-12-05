package io.cipherion.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.CallMade
import androidx.compose.material.icons.automirrored.outlined.CallMissed
import androidx.compose.material.icons.automirrored.outlined.CallReceived
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.GraphicEq
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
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
import io.cipherion.app.data.Calls
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Вкладка «Звонки»: идущие звонки и комнаты, история с перезвоном (как раздел звонков на сайте). */
@Composable
fun CallsTab() {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val chats by repo.chats.collectAsState()
    val current by Calls.ui.collectAsState()
    var history by remember { mutableStateOf<List<Calls.HistoryItem>?>(null) }
    var active by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    val startCall = rememberStartCall()
    val ask = rememberCallPermissions()
    LaunchedEffect(current == null) {
        runCatching { Calls.history() }.onSuccess { history = it; error = null }.onFailure { if (history == null) error = humanError(it) }
        active = runCatching { Calls.active() }.getOrDefault(emptyList())
    }
    Column(Modifier.fillMaxSize()) {
        TabHeader("Звонки", "Аудио, видео и голосовые комнаты")
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 110.dp)) {
            val live = active.filter { a -> current?.id != a.optString("id") }
            if (live.isNotEmpty()) item { Text("Сейчас идут", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(start = 8.dp, bottom = 6.dp)) }
            items(live, key = { "a" + it.optString("id") }) { a ->
                val chat = chats.firstOrNull { it.id == a.optString("chat") }
                Row(Modifier.fillMaxWidth().padding(bottom = 8.dp).glass(RoundedCornerShape(18.dp), c, shadow = false).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(chat?.title ?: a.optString("name"), chat?.avatar, 44.dp)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(chat?.title ?: a.optString("name"), color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                        Text((if (a.optBoolean("room")) "Голосовая комната" else "Звонок") + " · участников: " + (a.optJSONArray("participants")?.length() ?: 0), color = c.accent, fontSize = 12.sp)
                    }
                    Text("Войти", color = c.onAccent, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.clip(RoundedCornerShape(50)).background(c.accent)
                        .clickable { ask(a.optBoolean("video")) { scope.launch { runCatching { Calls.join(a) }.onFailure { toastText(context, humanError(it)) } } } }.padding(horizontal = 16.dp, vertical = 8.dp))
                }
            }
            val list = history
            when {
                list == null && error == null -> item { Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp) } }
                list == null -> item { Text(error ?: "", color = c.muted, modifier = Modifier.padding(16.dp)) }
                list.isEmpty() -> item {
                    Column(Modifier.fillMaxWidth().padding(top = 40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.size(64.dp).clip(CircleShape).background(c.accent.copy(alpha = .14f)), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Call, null, tint = c.accent, modifier = Modifier.size(30.dp)) }
                        Text("Звонков пока не было. Позвонить можно из чата — кнопка с трубкой вверху.", color = c.muted, fontSize = 14.sp, modifier = Modifier.padding(top = 14.dp, start = 24.dp, end = 24.dp))
                    }
                }
                else -> {
                    item { Text("История", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(start = 8.dp, bottom = 6.dp, top = 4.dp)) }
                    item {
                        Column(Modifier.fillMaxWidth().glass(RoundedCornerShape(20.dp), c, shadow = false).padding(vertical = 4.dp)) {
                            list.forEach { h ->
                                val chat = chats.firstOrNull { it.id == h.chat }
                                val missed = !h.outgoing && h.status in setOf("missed", "declined")
                                Row(Modifier.fillMaxWidth().clickable(enabled = chat != null && h.kind != "channel") { chat?.let { startCall(it, h.video) } }.padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically) {
                                    Avatar(h.title, chat?.avatar, 44.dp, saved = h.kind == "saved")
                                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                                        Text(h.title, color = if (missed) c.danger else c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            Icon(when { h.status == "room" -> Icons.Outlined.GraphicEq; missed -> Icons.AutoMirrored.Outlined.CallMissed; h.outgoing -> Icons.AutoMirrored.Outlined.CallMade; else -> Icons.AutoMirrored.Outlined.CallReceived },
                                                null, tint = if (missed) c.danger else c.muted, modifier = Modifier.size(14.dp))
                                            Text(" " + label(h) + " · " + listTime(h.created), color = c.muted, fontSize = 12.sp)
                                        }
                                    }
                                    if (chat != null && h.kind != "channel") Icon(if (h.video) Icons.Outlined.Videocam else Icons.Outlined.Call, "Позвонить", tint = c.accent, modifier = Modifier.size(22.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun label(h: Calls.HistoryItem) = when (h.status) {
    "room" -> "Голосовая комната"
    "missed" -> if (h.outgoing) "Без ответа" else "Пропущенный"
    "declined" -> "Отклонён"
    "ringing" -> "Вызов"
    "active" -> "Идёт"
    else -> (if (h.video) "Видеозвонок" else "Аудиозвонок") + if (h.outgoing) ", исходящий" else ", входящий"
}
