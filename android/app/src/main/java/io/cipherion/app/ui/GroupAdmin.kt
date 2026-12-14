package io.cipherion.app.ui

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import io.cipherion.app.data.Chat
import io.cipherion.app.data.MemberInfo
import io.cipherion.app.data.audit
import io.cipherion.app.data.chatFeatures
import io.cipherion.app.data.chatMembers
import io.cipherion.app.data.chatRaw
import io.cipherion.app.data.inviteLink
import io.cipherion.app.data.memberAction
import io.cipherion.app.data.report
import io.cipherion.app.data.setDefaultPermissions
import io.cipherion.app.data.statistics
import io.cipherion.app.data.updateChatInfo
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/*
 * Управление группой или каналом, как в public/groups.js: название, описание и фото,
 * участники и администраторы, права по умолчанию, ссылка-приглашение, медленный режим,
 * автоудаление, темы, комментарии, статистика и журнал действий.
 */

private val MemberPermissionLabels = linkedMapOf("text" to "Отправка сообщений", "photo" to "Фото", "video" to "Видео", "file" to "Файлы", "voice" to "Голосовые",
    "round" to "Видеосообщения", "poll" to "Опросы", "invite" to "Приглашать участников", "info" to "Менять информацию", "pin" to "Закреплять сообщения")
private val AdminPermissionLabels = linkedMapOf("info" to "Менять информацию", "invite" to "Приглашать", "remove" to "Удалять участников", "ban" to "Блокировать",
    "delete" to "Удалять сообщения", "edit" to "Редактировать публикации", "canPost" to "Публиковать", "pin" to "Закреплять", "poll" to "Опросы",
    "permissions" to "Права участников", "tags" to "Метки участников", "admins" to "Назначать администраторов")
private val SlowChoices = listOf(0 to "Выкл.", 10 to "10 с", 30 to "30 с", 60 to "1 мин", 300 to "5 мин", 900 to "15 мин", 3600 to "1 ч")
private val TtlChoices = listOf(0 to "Выкл.", 86400 to "1 день", 604800 to "1 неделя", 2592000 to "1 месяц")
private val roleNames = mapOf("owner" to "владелец", "admin" to "администратор", "banned" to "заблокирован", "subscriber" to "подписчик", "member" to "участник")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ManageChatScreen(chat: Chat, focus: String? = null, onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var raw by remember { mutableStateOf<JSONObject?>(null) }
    var members by remember { mutableStateOf<List<MemberInfo>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var title by remember { mutableStateOf(chat.title) }
    var about by remember { mutableStateOf(chat.about) }
    var avatar by remember { mutableStateOf<String?>(null) }
    var page by remember { mutableStateOf<String?>(null) }
    var sub by remember { mutableStateOf<String?>(null) }
    var target by remember { mutableStateOf<MemberInfo?>(null) }
    suspend fun load() {
        error = null
        runCatching { raw = repo.chatRaw(chat.id); members = repo.chatMembers(chat.id) }.onFailure { error = humanError(it) }
    }
    LaunchedEffect(chat.id) { load() }
    val pickAvatar = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.act(context) { avatar = repo.uploadImage(uri); toastText(context, "Фото загружено — нажмите «Сохранить»") }
    }
    when (page) {
        "stats" -> { StatsPage(chat) { page = null }; return }
        "audit" -> { AuditPage(chat) { page = null }; return }
    }
    if (focus == "audit") { AuditPage(chat, onClose); return }
    sub?.let { f -> ManageChatScreen(chat, focus = f) { sub = null; scope.launch { load() } }; return }
    // Отдельные списки из профиля сообщества: администраторы, участники, заблокированные.
    if (focus == "admins" || focus == "members" || focus == "banned") {
        val title = when (focus) { "admins" -> "Администраторы"; "banned" -> "Заблокированные"; else -> if (chat.isChannel) "Подписчики" else "Участники" }
        SettingsPageFrame(title, onClose) {
            if (raw == null) { LoadingBox(error) { scope.launch { load() } }; return@SettingsPageFrame }
            val list = members.filter { m -> when (focus) { "admins" -> m.role == "owner" || m.role == "admin"; "banned" -> m.role == "banned"; else -> m.role != "banned" } }
                .sortedBy { listOf("owner", "admin", "member", "subscriber", "banned").indexOf(it.role).let { i -> if (i < 0) 9 else i } }
            if (focus == "members") {
                Caption("Добавить")
                UserSearch(members.map { it.user.id }.toSet(), {}) { u -> scope.act(context, "${u.name} добавлен(а)") { repo.memberAction(chat.id, u.id, "invite"); load() } }
            }
            if (focus == "admins" && chat.owner) Hint("Чтобы назначить администратора, откройте участника в списке «${if (chat.isChannel) "Подписчики" else "Участники"}».")
            if (list.isEmpty()) Hint(if (focus == "banned") "Заблокированных нет." else "Список пуст.")
            else Group {
                list.forEach { m ->
                    Row(Modifier.fillMaxWidth().clickable(enabled = m.user.id != repo.me?.id && m.role != "owner") { target = m }.padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Avatar(m.user.name, m.user.avatar, 40.dp)
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(m.user.name + if (m.user.id == repo.me?.id) " (вы)" else "", color = c.text, fontSize = 15.sp)
                            Text(listOfNotNull(roleNames[m.role], m.tag.ifBlank { null }, m.user.username?.let { "@$it" }).joinToString(" · "), color = if (m.role == "banned") c.danger else c.muted, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
        target?.let { m -> MemberDialog(chat, m, onDone = { target = null; scope.launch { load() } }) }
        return
    }
    SettingsPageFrame("Изм.", onClose) {
        val r = raw
        if (r == null) { LoadingBox(error) { scope.launch { load() } }; return@SettingsPageFrame }
        Caption("Информация")
        Group {
            Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.clip(CircleShape).clickable { pickAvatar.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                    Avatar(title.ifBlank { chat.title }, avatar ?: chat.avatar, 64.dp)
                }
                Column(Modifier.weight(1f).padding(start = 14.dp)) {
                    Text("Изменить фото", color = c.accent, fontSize = 14.sp, modifier = Modifier.clickable { pickAvatar.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) })
                    Text(members(chat.memberCount, chat.isChannel), color = c.muted, fontSize = 12.sp)
                }
            }
            Column(Modifier.padding(horizontal = 14.dp, vertical = 4.dp)) {
                InputField("Название", title, { title = it.take(80) })
                InputField("Описание", about, { about = it.take(500) }, placeholder = "Расскажите, о чём это сообщество", singleLine = false)
            }
        }
        PrimaryButton("Сохранить", enabled = title.isNotBlank()) { scope.act(context, "Сохранено") { repo.updateChatInfo(chat.id, title, about, avatar) } }
        // Разделы сообщества (cp-list на сайте) — здесь, а не на экране профиля.
        Group {
            val staff = members.count { it.role == "owner" || it.role == "admin" }
            val banned = members.count { it.role == "banned" }
            PanelRow(Icons.Outlined.Shield, "green", "Администраторы", staff.toString(), true) { sub = "admins" }
            PanelRow(Icons.Outlined.Group, "blue", if (chat.isChannel) "Подписчики" else "Участники", (members.size - banned).toString(), false) { sub = "members" }
            PanelRow(Icons.Outlined.Close, "red", "Заблокированные", banned.takeIf { it > 0 }?.toString().orEmpty(), false) { sub = "banned" }
            PanelRow(Icons.Outlined.History, "gray", "Недавние действия", "", false) { page = "audit" }
            PanelRow(Icons.Outlined.BarChart, "purple", "Статистика", "", false) { page = "stats" }
        }

        if (chat.owner) {
            Caption("Ссылка-приглашение")
            Group {
                NavRow("Создать или показать ссылку", detail = "По ссылке можно вступить без приглашения администратора") {
                    scope.act(context) {
                        val link = repo.inviteLink(chat.id)
                        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link), "Ссылка-приглашение"))
                    }
                }
            }
        }

        Caption("Настройки")
        Group {
            if (chat.isGroup) {
                ToggleRow("Темы", r.optInt("forum") == 1, "Разделить группу на отдельные обсуждения") { on ->
                    scope.act(context) { raw = JSONObject(r.toString()).put("forum", if (on) 1 else 0); repo.chatFeatures(chat.id, JSONObject().put("forum", on)) }
                }
            }
            if (chat.isChannel && chat.owner) {
                ToggleRow("Комментарии", r.optInt("comments") == 1, "Подписчики обсуждают публикации") { on ->
                    scope.act(context) { raw = JSONObject(r.toString()).put("comments", if (on) 1 else 0); repo.chatFeatures(chat.id, JSONObject().put("comments", on)) }
                }
                ToggleRow("Реакции", r.optInt("reactions_enabled", 1) != 0, "Подписчики ставят реакции на публикации") { on ->
                    scope.act(context) { raw = JSONObject(r.toString()).put("reactions_enabled", if (on) 1 else 0); repo.api.call("/chats/${chat.id}", "PATCH", JSONObject().put("reactionsEnabled", on)) }
                }
            }
        }
        if (chat.isGroup) {
            Caption("Медленный режим")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                SlowChoices.forEach { (v, label) ->
                    Chip(label, r.optInt("slow_mode") == v) { scope.act(context) { repo.chatFeatures(chat.id, JSONObject().put("slowMode", v)); raw = JSONObject(r.toString()).put("slow_mode", v) } }
                }
            }
            Hint("Участники смогут отправлять сообщения не чаще выбранного интервала. На администраторов не действует.")
        }
        Caption("Автоудаление сообщений")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            TtlChoices.forEach { (v, label) ->
                Chip(label, r.optInt("ttl") == v) { scope.act(context) { repo.chatFeatures(chat.id, JSONObject().put("ttl", v)); raw = JSONObject(r.toString()).put("ttl", v) } }
            }
        }

        if (!chat.isChannel) {
            Caption("Что могут участники")
            val perms = runCatching { JSONObject(r.optString("permissions", "{}")) }.getOrDefault(JSONObject())
            Group {
                MemberPermissionLabels.forEach { (k, label) ->
                    val on = perms.optBoolean(k, k !in setOf("info", "pin"))
                    ToggleRow(label, on) { v ->
                        val next = MemberPermissionLabels.keys.associateWith { key -> if (key == k) v else perms.optBoolean(key, key !in setOf("info", "pin")) }
                        scope.act(context) { repo.setDefaultPermissions(chat.id, next); raw = JSONObject(r.toString()).put("permissions", JSONObject(next as Map<*, *>).toString()) }
                    }
                }
            }
        }

    }
    target?.let { m -> MemberDialog(chat, m, onDone = { target = null; scope.launch { load() } }) }
}

@Composable
private fun MemberDialog(chat: Chat, m: MemberInfo, onDone: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var admin by remember { mutableStateOf(false) }
    var tagging by remember { mutableStateOf(false) }
    var tag by remember { mutableStateOf(m.tag) }
    var confirm by remember { mutableStateOf<Pair<String, String>?>(null) }
    fun act(action: String, ok: String, extra: JSONObject.() -> Unit = {}) = scope.act(context, ok) { repo.memberAction(chat.id, m.user.id, action, extra); onDone() }
    if (admin) {
        val current = m.rules.optJSONObject("admin")
        val chosen = remember { mutableStateOf(AdminPermissionLabels.keys.associateWith { k -> current?.optBoolean(k) ?: (k !in setOf("admins", "permissions")) }) }
        AlertDialog(onDismissRequest = { admin = false }, containerColor = MenuBg,
            title = { Text("Права администратора", color = c.text) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    AdminPermissionLabels.forEach { (k, label) -> ToggleRow(label, chosen.value[k] == true) { v -> chosen.value = chosen.value + (k to v) } }
                }
            },
            confirmButton = { TextButton({ admin = false; act("admin", "Администратор назначен") { put("enabled", true); put("permissions", JSONObject(chosen.value as Map<*, *>)) } }) { Text("Назначить", color = c.accent) } },
            dismissButton = { TextButton({ admin = false }) { Text("Отмена", color = c.muted) } })
        return
    }
    if (tagging) {
        AlertDialog(onDismissRequest = { tagging = false }, containerColor = MenuBg, title = { Text("Метка участника", color = c.text) },
            text = { InputField(null, tag, { tag = it.take(30) }, placeholder = "Например, модератор") },
            confirmButton = { TextButton({ tagging = false; act("tag", "Метка сохранена") { put("tag", tag) } }) { Text("Сохранить", color = c.accent) } },
            dismissButton = { TextButton({ tagging = false }) { Text("Отмена", color = c.muted) } })
        return
    }
    confirm?.let { (action, question) ->
        AlertDialog(onDismissRequest = { confirm = null }, containerColor = MenuBg, title = { Text(question, color = c.text) },
            confirmButton = { TextButton({ confirm = null; act(action, "Готово") }) { Text("Да", color = c.danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text("Отмена", color = c.muted) } })
        return
    }
    AlertDialog(onDismissRequest = onDone, containerColor = MenuBg, confirmButton = {},
        title = { Row(verticalAlignment = Alignment.CenterVertically) { Avatar(m.user.name, m.user.avatar, 40.dp); Spacer(Modifier.width(12.dp)); Text(m.user.name, color = c.text, fontSize = 18.sp) } },
        text = {
            Column {
                @Composable fun item(label: String, danger: Boolean = false, onClick: () -> Unit) =
                    Text(label, color = if (danger) c.danger else c.text, fontSize = 16.sp, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable(onClick = onClick).padding(vertical = 12.dp, horizontal = 4.dp))
                if (chat.owner && m.role != "banned") {
                    if (m.role == "admin") item("Снять права администратора") { act("admin", "Права сняты") { put("enabled", false) } }
                    else item("Назначить администратором") { admin = true }
                    item("Передать владение") { confirm = "transfer" to "Передать владение ${m.user.name}? Вы станете обычным участником." }
                }
                if (chat.staff && m.role != "banned") item("Изменить метку") { tagging = true }
                if (chat.staff) {
                    if (m.role == "banned") item("Разблокировать") { act("unban", "Разблокирован(а)") }
                    else {
                        item("Удалить из ${if (chat.isChannel) "канала" else "группы"}", danger = true) { confirm = "remove" to "Удалить ${m.user.name}?" }
                        item("Заблокировать", danger = true) { confirm = "ban" to "Заблокировать ${m.user.name}? Он(а) не сможет вернуться по ссылке." }
                    }
                }
            }
        })
}


@Composable
private fun StatsPage(chat: Chat, onClose: () -> Unit) {
    val c = LocalCipher.current
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(attempt) { runCatching { data = CipherionApp.repo.statistics(chat.id) }.onFailure { error = humanError(it) } }
    SettingsPageFrame("Статистика", onClose) {
        val d = data ?: run { LoadingBox(error) { error = null; attempt++ }; return@SettingsPageFrame }
        Row(Modifier.padding(top = 8.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            listOf((if (chat.isChannel) "Подписчики" else "Участники") to d.optInt("members"), "Сообщения" to d.optInt("messages")).forEach { (label, n) ->
                Column(Modifier.weight(1f).glass(RoundedCornerShape(18.dp), c, shadow = false).padding(16.dp)) {
                    Text(n.toString(), color = c.text, fontSize = 26.sp, fontWeight = FontWeight.SemiBold)
                    Text(label, color = c.muted, fontSize = 13.sp)
                }
            }
        }
        val days = d.optJSONArray("days")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty().reversed()
        Caption("Сообщения по дням")
        if (days.isEmpty()) Hint("Пока нет сообщений")
        val max = days.maxOfOrNull { it.optInt("count") }?.coerceAtLeast(1) ?: 1
        Group {
            days.forEach { day ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(day.optString("day").drop(5).replace('-', '.'), color = c.muted, fontSize = 12.sp, modifier = Modifier.width(48.dp))
                    Box(Modifier.weight(1f).height(10.dp)) {
                        Box(Modifier.fillMaxWidth(day.optInt("count") / max.toFloat()).height(10.dp).clip(RoundedCornerShape(5.dp)).background(c.accent))
                    }
                    Text(day.optInt("count").toString(), color = c.text, fontSize = 12.sp, modifier = Modifier.padding(start = 8.dp).width(36.dp))
                }
            }
        }
    }
}

private val AuditLabels = mapOf("info" to "изменил(а) информацию", "pin" to "закрепил(а) сообщение", "unpin-all" to "открепил(а) все сообщения", "permissions" to "изменил(а) права",
    "invite" to "добавил(а) участника", "remove" to "удалил(а) участника", "ban" to "заблокировал(а) участника", "unban" to "разблокировал(а) участника",
    "admin" to "изменил(а) администраторов", "transfer" to "передал(а) владение", "tag" to "изменил(а) метку", "restrict" to "ограничил(а) участника", "features" to "изменил(а) настройки")

@Composable
private fun AuditPage(chat: Chat, onClose: () -> Unit) {
    val c = LocalCipher.current
    var rows by remember { mutableStateOf<List<JSONObject>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(attempt) { runCatching { rows = CipherionApp.repo.audit(chat.id) }.onFailure { error = humanError(it) } }
    val fmt = remember { SimpleDateFormat("d MMM, HH:mm", Locale("ru")) }
    SettingsPageFrame("Журнал действий", onClose) {
        val list = rows ?: run { LoadingBox(error) { error = null; attempt++ }; return@SettingsPageFrame }
        Spacer(Modifier.height(8.dp))
        if (list.isEmpty()) Hint("Действий пока не было")
        Group {
            list.forEach { a ->
                Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp)) {
                    Text(a.optString("name") + " " + (AuditLabels[a.optString("action")] ?: a.optString("action")), color = c.text, fontSize = 14.sp)
                    Text(fmt.format(Date(a.optLong("created"))), color = c.muted, fontSize = 12.sp)
                }
            }
        }
    }
}

/** Жалоба на пользователя (profiles.js → /reports). */
@Composable
fun ReportDialog(userId: String, name: String, onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val reasons = listOf("Спам", "Мошенничество", "Оскорбления", "Насилие", "Недопустимый контент", "Другое")
    var reason by remember { mutableStateOf(reasons[0]) }
    var details by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg,
        title = { Text("Пожаловаться на $name", color = c.text) },
        text = {
            Column {
                @OptIn(ExperimentalLayoutApi::class)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { reasons.forEach { r -> Chip(r, reason == r) { reason = r } } }
                InputField("Подробности", details, { details = it.take(1500) }, placeholder = "Необязательно", singleLine = false)
            }
        },
        confirmButton = { TextButton({ scope.act(context, "Жалоба отправлена модераторам") { CipherionApp.repo.report(userId, reason + if (details.isNotBlank()) ": $details" else "") }; onClose() }) { Text("Отправить", color = c.danger) } },
        dismissButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } })
}

/** «Защита контента» (public/content-protection.js): владелец сообщества или любой участник личного чата. */
@Composable
fun ProtectionDialog(chat: io.cipherion.app.data.Chat, onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val on = chat.protected
    androidx.compose.material3.AlertDialog(onDismissRequest = onClose, containerColor = MenuBg,
        title = { Text(if (on) "Выключить защиту контента?" else "Включить защиту контента?", color = c.text) },
        text = { Text(if (chat.kind == "direct") "Сообщения этого чата нельзя будет пересылать, копировать и сохранять, а экран — снимать. Правило действует для обоих собеседников."
            else "Подписчики и участники не смогут пересылать, копировать и сохранять сообщения, а также снимать экран. Владелец и администраторы сохраняют полный доступ.", color = c.muted) },
        confirmButton = { androidx.compose.material3.TextButton({
            onClose()
            scope.act(context, if (on) "Защита выключена" else "Защита включена") {
                CipherionApp.repo.api.call("/chats/${chat.id}/protection", "POST", org.json.JSONObject().put("enabled", !on)); CipherionApp.repo.refreshChats()
            }
        }) { Text(if (on) "Выключить" else "Включить", color = c.accent) } },
        dismissButton = { androidx.compose.material3.TextButton(onClose) { Text("Отмена", color = c.muted) } })
}
