package io.cipherion.app.ui

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Story
import io.cipherion.app.data.publishStory
import io.cipherion.app.data.storyDelete
import io.cipherion.app.data.storyReact
import io.cipherion.app.data.storyReply
import io.cipherion.app.data.storyViewers
import io.cipherion.app.data.uploadMedia
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Открыт ли редактор истории (кнопка «+» в ленте историй). */
internal var storyComposer by androidx.compose.runtime.mutableStateOf(false)

private val StoryBackgrounds = listOf("#153d32", "#1f2a6b", "#5b1f6b", "#8a2b2b", "#a35a00", "#0f5e73", "#222222", "#f4e9d8")
private val StoryAudiences = listOf("everyone" to "Все", "contacts" to "Контакты", "friends" to "Близкие друзья", "self" to "Только я")

/** Новая история как в stories.js: фото, видео или текст на цветном фоне, подпись и аудитория. Публикация — с VIP. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StoryCreator(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val repo = CipherionApp.repo
    var uri by remember { mutableStateOf<Uri?>(null) }
    var video by remember { mutableStateOf(false) }
    var caption by remember { mutableStateOf("") }
    var background by remember { mutableStateOf(StoryBackgrounds[0]) }
    var audience by remember { mutableStateOf("contacts") }
    var replies by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { u ->
        if (u != null) { uri = u; video = context.contentResolver.getType(u)?.startsWith("video/") == true }
    }
    BackHandler(onBack = onClose)
    val bg = runCatching { Color(android.graphics.Color.parseColor(background)) }.getOrDefault(Color.DarkGray)
    val ink = if (background == "#f4e9d8") Color(0xFF222222) else Color.White
    Column(Modifier.fillMaxSize().background(Color.Black).statusBarsPadding().navigationBarsPadding().imePadding()) {
        Row(Modifier.fillMaxWidth().padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(CircleShape).clickable(onClick = onClose), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Close, "Закрыть", tint = Color.White) }
            Text("Новая история", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f).padding(start = 8.dp))
            Text(if (uri == null) "Фото или видео" else "Заменить", color = c.accent, fontSize = 15.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp))
                .clickable { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)) }.padding(8.dp))
        }
        Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp).clip(RoundedCornerShape(22.dp)).background(bg), contentAlignment = Alignment.Center) {
            val u = uri
            if (u != null && !video) AsyncImage(u, null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
            else if (u != null) Text("🎬 Видео выбрано", color = Color.White, fontSize = 18.sp)
            Box(Modifier.fillMaxWidth().padding(24.dp).align(if (u == null) Alignment.Center else Alignment.BottomCenter)
                .then(if (u != null) Modifier.background(Color(0x80000000), RoundedCornerShape(14.dp)).padding(12.dp) else Modifier)) {
                if (caption.isEmpty()) Text(if (u == null) "Напишите что-нибудь" else "Подпись", color = ink.copy(alpha = .6f), fontSize = if (u == null) 26.sp else 16.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                BasicTextField(caption, { caption = it.take(2000) }, textStyle = TextStyle(color = ink, fontSize = if (u == null) 26.sp else 16.sp, textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold),
                    cursorBrush = SolidColor(ink), modifier = Modifier.fillMaxWidth())
            }
        }
        Column(Modifier.padding(12.dp).verticalScroll(rememberScrollState())) {
            if (uri == null) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StoryBackgrounds.forEach { hex ->
                    val col = Color(android.graphics.Color.parseColor(hex))
                    Box(Modifier.size(30.dp).clip(CircleShape).background(col).border(2.dp, if (hex == background) Color.White else Color.Transparent, CircleShape).clickable { background = hex })
                }
            }
            Text("Кто увидит", color = Color(0xCCFFFFFF), fontSize = 12.sp, modifier = Modifier.padding(top = 12.dp, bottom = 6.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { StoryAudiences.forEach { (k, label) -> Chip(label, audience == k) { audience = k } } }
            Row(Modifier.padding(top = 8.dp).clickable { replies = !replies }, verticalAlignment = Alignment.CenterVertically) {
                Text(if (replies) "☑" else "☐", color = Color.White, fontSize = 18.sp)
                Text("Разрешить ответы и реакции", color = Color.White, fontSize = 14.sp, modifier = Modifier.padding(start = 8.dp))
            }
            Box(Modifier.padding(top = 12.dp).fillMaxWidth().height(50.dp).clip(RoundedCornerShape(16.dp)).background(c.accent)
                .clickable(enabled = !busy && (uri != null || caption.isNotBlank())) {
                    busy = true
                    scope.launch {
                        runCatching {
                            val u = uri
                            if (u == null) repo.publishStory("text", null, caption.trim(), audience, JSONObject().put("background", background).put("color", if (ink == Color.White) "#ffffff" else "#222222"), replies)
                            else {
                                val out = repo.media.prepare(u, asPhoto = !video)
                                repo.publishStory(if (video) "video" else "photo", repo.uploadMedia(out), caption.trim(), audience, null, replies)
                            }
                        }.onSuccess { toastText(context, "История опубликована на 24 часа"); onClose() }.onFailure { toastText(context, humanError(it)) }
                        busy = false
                    }
                }, contentAlignment = Alignment.Center) {
                if (busy) CircularProgressIndicator(Modifier.size(22.dp), color = c.onAccent, strokeWidth = 2.dp)
                else Text("Опубликовать", color = c.onAccent, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

/** Низ просмотра истории: ответ и реакции для чужих, просмотры и удаление — для своих. */
@Composable
fun StoryFooter(story: Story, modifier: Modifier, onPause: (Boolean) -> Unit, onDeleted: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val repo = CipherionApp.repo
    var reply by remember(story.id) { mutableStateOf("") }
    var viewers by remember { mutableStateOf<JSONObject?>(null) }
    var confirm by remember { mutableStateOf(false) }
    Row(modifier.fillMaxWidth().navigationBarsPadding().imePadding().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
        if (story.own) {
            Row(Modifier.clip(RoundedCornerShape(50)).background(Color(0x66000000)).clickable {
                onPause(true); scope.launch { runCatching { viewers = repo.storyViewers(story.id) }.onFailure { toastText(context, humanError(it)); onPause(false) } }
            }.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Visibility, null, tint = Color.White, modifier = Modifier.size(18.dp))
                Text("Просмотры", color = Color.White, fontSize = 14.sp, modifier = Modifier.padding(start = 6.dp))
            }
            Box(Modifier.weight(1f))
            Box(Modifier.size(44.dp).clip(CircleShape).background(Color(0x66000000)).clickable { onPause(true); confirm = true }, contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Delete, "Удалить", tint = Color.White)
            }
        } else {
            Box(Modifier.weight(1f).clip(RoundedCornerShape(24.dp)).background(Color(0x66000000)).border(1.dp, Color(0x55FFFFFF), RoundedCornerShape(24.dp)).padding(horizontal = 16.dp, vertical = 12.dp)) {
                if (reply.isEmpty()) Text("Ответить…", color = Color(0xAAFFFFFF), fontSize = 15.sp)
                BasicTextField(reply, { reply = it.take(1000) }, singleLine = true, textStyle = TextStyle(color = Color.White, fontSize = 15.sp), cursorBrush = SolidColor(Color.White),
                    modifier = Modifier.fillMaxWidth().onFocusChanged { onPause(it.isFocused) })
            }
            if (reply.isNotBlank()) Box(Modifier.padding(start = 6.dp).size(44.dp).clip(CircleShape).background(Color(0x66000000)).clickable {
                val text = reply.trim(); reply = ""
                scope.launch { runCatching { repo.storyReply(story.id, text) }.onSuccess { toastText(context, "Ответ отправлен в личный чат") }.onFailure { toastText(context, humanError(it)) }; onPause(false) }
            }, contentAlignment = Alignment.Center) { Icon(Icons.AutoMirrored.Filled.Send, "Отправить", tint = Color.White) }
            else listOf("❤️", "🔥", "😂").forEach { e ->
                Text(e, fontSize = 26.sp, modifier = Modifier.padding(start = 6.dp).clip(CircleShape).clickable {
                    scope.launch { runCatching { repo.storyReact(story.id, e) }.onSuccess { toastText(context, "Реакция отправлена") }.onFailure { toastText(context, humanError(it)) } }
                }.padding(4.dp))
            }
        }
    }
    viewers?.let { v ->
        val list = v.optJSONArray("viewers")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()
        AlertDialog(onDismissRequest = { viewers = null; onPause(false) }, containerColor = MenuBg, title = { Text("Просмотры · ${list.size}") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    if (list.isEmpty()) Text("Пока никто не посмотрел")
                    list.forEach { row ->
                        val u = io.cipherion.app.data.User.parse(row.optJSONObject("user"))
                        Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Avatar(u?.name ?: "?", u?.avatar, 36.dp)
                            Text((u?.name ?: "Пользователь") + (row.optString("reaction").ifBlank { null }?.takeUnless { it == "null" }?.let { " $it" } ?: ""), modifier = Modifier.padding(start = 10.dp))
                        }
                    }
                }
            },
            confirmButton = { TextButton({ viewers = null; onPause(false) }) { Text("Закрыть") } })
    }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false; onPause(false) }, containerColor = MenuBg, title = { Text("Удалить историю?") },
        confirmButton = { TextButton({ confirm = false; scope.launch { runCatching { repo.storyDelete(story.id) }.onSuccess { onDeleted() }.onFailure { toastText(context, humanError(it)) }; onPause(false) } }) { Text("Удалить", color = LocalCipher.current.danger) } },
        dismissButton = { TextButton({ confirm = false; onPause(false) }) { Text("Отмена") } })
}
