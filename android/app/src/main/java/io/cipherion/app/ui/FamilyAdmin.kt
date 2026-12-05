package io.cipherion.app.ui

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.uploadMedia
import org.json.JSONArray
import org.json.JSONObject

private fun JSONArray?.objects(): List<JSONObject> = this?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()

// ---------- семья и дети (server/family.js, public/extensions.js familyPage) ----------

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FamilyPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var f by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var rulesFor by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(tick) { runCatching { repo.api.obj("/family") }.onSuccess { f = it; error = null }.onFailure { error = humanError(it) } }
    rulesFor?.let { child -> FamilyRulesPage(child) { rulesFor = null; tick++ }; return }
    SettingsPageFrame("Семья и дети", onClose) {
        val data = f
        if (data == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        val child = data.optJSONObject("child")
        Spacer(Modifier.height(8.dp))
        if (child != null) {
            Group {
                Column(Modifier.padding(16.dp)) {
                    Text("Ваш аккаунт защищён семейными настройками", color = c.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text("Родитель управляет разрешениями и видит сигналы риска, но эта панель не открывает вашу переписку. Фильтр текста ограничен; он не гарантирует обнаружение всех опасностей.", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
                }
            }
            val r = child.optJSONObject("rules") ?: JSONObject()
            Caption("Правила")
            Group {
                NavRow("Сообщества", if (r.optBoolean("groups")) "разрешены" else "закрыты") {}
                RowDivider(); NavRow("Вложения", if (r.optBoolean("media")) "разрешены" else "закрыты") {}
                RowDivider(); NavRow("Ссылки", if (r.optBoolean("links")) "разрешены" else "закрыты") {}
                RowDivider(); NavRow("AI", if (r.optBoolean("ai")) "разрешён" else "закрыт") {}
                RowDivider(); NavRow("Звонки", CallRules.firstOrNull { it.first == r.optString("calls") }?.second) {}
                RowDivider(); NavRow("Лимит в день", r.optInt("dailyMinutes").toString() + " мин") {}
                RowDivider(); NavRow("Ночной режим", "%02d:00–%02d:00".format(r.optInt("nightStart"), r.optInt("nightEnd"))) {}
            }
            if (!child.optBoolean("linked")) {
                Hint("Пока родитель не привязан, обычные функции недоступны.")
                var code by remember { mutableStateOf<String?>(null) }
                PrimaryButton("Получить одноразовый код") { scope.act(context) { code = repo.api.obj("/family/code", "POST", JSONObject()).getString("code") } }
                code?.let { k ->
                    Group { NavRow(k, "Скопировать", "Передайте родителю, срок 24 часа") { copyText(context, k, "Код скопирован") } }
                }
            } else {
                var username by remember { mutableStateOf("") }
                Caption("Запросить новый контакт")
                InputField(null, username, { username = it.trim().removePrefix("@") }, "username")
                PrimaryButton("Отправить запрос родителю", enabled = username.isNotEmpty()) {
                    scope.act(context, "Запрос отправлен") { repo.api.call("/family/request", "POST", JSONObject().put("username", username)); username = "" }
                }
            }
            if (child.optBoolean("eligible")) {
                var ask by remember { mutableStateOf(false) }
                Hint("Вам исполнилось 18 лет. При переходе расписание, ограничения и доступ родителя к управлению будут отключены.")
                PrimaryButton("Перейти на обычный аккаунт", danger = true) { ask = true }
                if (ask) AlertDialog(onDismissRequest = { ask = false }, containerColor = MenuBg,
                    title = { Text("Отключить семейные ограничения?", color = c.text) },
                    text = { Text("Родительский доступ к настройкам аккаунта будет снят.", color = c.muted) },
                    confirmButton = { TextButton({ ask = false; scope.act(context, "Готово") { repo.api.call("/family/independent", "POST", JSONObject().put("confirm", true)); tick++ } }) { Text("Отключить", color = c.danger) } },
                    dismissButton = { TextButton({ ask = false }) { Text("Отмена", color = c.muted) } })
            }
            return@SettingsPageFrame
        }
        Hint("Привязка подтверждает владение обоими аккаунтами. Она не является документальной проверкой возраста или законного представительства.")
        var code by remember { mutableStateOf("") }
        var consent by remember { mutableStateOf(false) }
        InputField("Одноразовый код ребёнка", code, { code = it.trim() })
        Group { ToggleRow("Я родитель или законный представитель", consent, "и согласен с обработкой даты рождения и семейных настроек") { consent = it } }
        PrimaryButton("Привязать детский аккаунт", enabled = code.isNotEmpty() && consent) {
            scope.act(context, "Аккаунт привязан") { repo.api.call("/family/link", "POST", JSONObject().put("code", code).put("consent", true)); code = ""; tick++ }
        }
        data.optJSONArray("children").objects().forEach { ch ->
            Caption(ch.optString("name") + " · " + ch.optInt("age") + " лет")
            Group {
                NavRow("Правила безопасности") { rulesFor = ch }
                RowDivider()
                var endAsk by remember { mutableStateOf(false) }
                NavRow("Завершить сессии ребёнка", danger = true) { endAsk = true }
                if (endAsk) AlertDialog(onDismissRequest = { endAsk = false }, containerColor = MenuBg,
                    title = { Text("Завершить все сессии ребёнка?", color = c.text) },
                    confirmButton = { TextButton({ endAsk = false; scope.act(context, "Сессии завершены") { repo.api.call("/family/sessions", "DELETE", JSONObject().put("child", ch.getString("id"))) } }) { Text("Завершить", color = c.danger) } },
                    dismissButton = { TextButton({ endAsk = false }) { Text("Отмена", color = c.muted) } })
            }
            val contacts = ch.optJSONArray("contacts").objects()
            if (contacts.isNotEmpty()) {
                Group {
                    contacts.forEachIndexed { i, t ->
                        if (i > 0) RowDivider()
                        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 9.dp)) {
                            Text(t.optString("name") + " · @" + t.optString("username"), color = c.text, fontSize = 14.sp)
                            Text(when (t.optString("status")) { "pending" -> "ожидает"; "approved" -> "разрешён"; else -> "заблокирован" }, color = c.muted, fontSize = 12.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 6.dp)) {
                                listOf("approved" to "Разрешить", "blocked" to "Блокировать").forEach { (st, label) ->
                                    Chip(label, t.optString("status") == st) {
                                        scope.act(context) { repo.api.call("/family/contact", "POST", JSONObject().put("child", ch.getString("id")).put("target", t.getString("target")).put("status", st)); tick++ }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            Hint("Сигналы риска: " + ch.optJSONArray("events").objects().size + ". Содержимое сообщений не показывается.")
        }
    }
}

private val CallRules = listOf("family" to "Только семья", "approved" to "Одобренные контакты", "off" to "Выключить")

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FamilyRulesPage(child: JSONObject, onClose: () -> Unit) {
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val r = child.optJSONObject("rules") ?: JSONObject()
    var groups by remember { mutableStateOf(r.optBoolean("groups")) }
    var media by remember { mutableStateOf(r.optBoolean("media")) }
    var links by remember { mutableStateOf(r.optBoolean("links")) }
    var ai by remember { mutableStateOf(r.optBoolean("ai")) }
    var calls by remember { mutableStateOf(r.optString("calls", "family")) }
    var minutes by remember { mutableStateOf(r.optInt("dailyMinutes", 60).toString()) }
    var nightStart by remember { mutableStateOf(r.optInt("nightStart", 21).toString()) }
    var nightEnd by remember { mutableStateOf(r.optInt("nightEnd", 8).toString()) }
    var zone by remember { mutableStateOf(r.optString("timezone", "Europe/Moscow")) }
    SettingsPageFrame("Правила · " + child.optString("name"), onClose) {
        Hint("По умолчанию закрыты новые контакты, сообщества, файлы, ссылки и AI. Родитель не получает доступ к перепискам. Проверка текста — базовый фильтр, а не полноценная AI-модерация.")
        Group {
            ToggleRow("Разрешить одобренные сообщества", groups) { groups = it }
            RowDivider(); ToggleRow("Разрешить вложения", media, "Без автоматической проверки изображений") { media = it }
            RowDivider(); ToggleRow("Разрешить ссылки", links) { links = it }
            RowDivider(); ToggleRow("Разрешить AI", ai, "При наличии безопасного провайдера") { ai = it }
        }
        Caption("Звонки")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { CallRules.forEach { (k, t) -> Chip(t, calls == k) { calls = k } } }
        InputField("Лимит минут в день (1–1440)", minutes, { minutes = it.filter(Char::isDigit).take(4) })
        InputField("Начало запрета (час, 0–23)", nightStart, { nightStart = it.filter(Char::isDigit).take(2) })
        InputField("Конец запрета (час, 0–23)", nightEnd, { nightEnd = it.filter(Char::isDigit).take(2) })
        InputField("Часовой пояс", zone, { zone = it.trim() })
        PrimaryButton("Сохранить") {
            scope.act(context, "Правила сохранены") {
                repo.api.call("/family/rules", "PATCH", JSONObject().put("child", child.getString("id")).put("groups", groups).put("media", media).put("links", links).put("ai", ai)
                    .put("calls", calls).put("dailyMinutes", minutes.toIntOrNull() ?: 60).put("nightStart", nightStart.toIntOrNull() ?: 21).put("nightEnd", nightEnd.toIntOrNull() ?: 8).put("timezone", zone))
            }
        }
        Caption("Одобренные сообщества")
        val chats by repo.chats.collectAsState()
        Group {
            chats.filter { it.kind != "direct" && it.kind != "saved" }.forEachIndexed { i, ch ->
                if (i > 0) RowDivider()
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(ch.title, color = LocalCipher.current.text, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    TextButton({ scope.act(context, "Правило сохранено") { repo.api.call("/family/group", "POST", JSONObject().put("child", child.getString("id")).put("chat", ch.id).put("allow", true)) } }) { Text("Одобрить", color = LocalCipher.current.accent, fontSize = 13.sp) }
                    TextButton({ scope.act(context, "Одобрение отозвано") { repo.api.call("/family/group", "POST", JSONObject().put("child", child.getString("id")).put("chat", ch.id).put("allow", false)) } }) { Text("Отозвать", color = LocalCipher.current.muted, fontSize = 13.sp) }
                }
            }
        }
    }
}


// ---------- VIP Cloud (server/vip.js /api/cloud) ----------

@Composable
fun CloudPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<JSONObject>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var q by remember { mutableStateOf("") }
    var note by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var remove by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(tick) { runCatching { repo.api.arr("/cloud").objects() }.onSuccess { items = it; error = null }.onFailure { error = humanError(it) } }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri ?: return@rememberLauncherForActivityResult
        busy = true
        scope.act(context, "Файл загружен") {
            try {
                val out = repo.media.prepare(uri, false)
                val id = repo.uploadMedia(out)
                repo.api.call("/cloud", "POST", JSONObject().put("title", out.name.take(120)).put("media", id)); tick++
            } finally { busy = false }
        }
    }
    SettingsPageFrame("VIP Cloud", onClose) {
        val list = items
        if (list == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Hint("Личные файлы и заметки. Доступны только вашему аккаунту.")
        InputField(null, q, { q = it }, "Поиск по названию и тексту")
        PrimaryButton("Добавить заметку или ссылку") { note = true }
        PrimaryButton(if (busy) "Загрузка…" else "Загрузить файл", enabled = !busy) { pick.launch(arrayOf("*/*")) }
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth().padding(horizontal = 16.dp), color = c.accent)
        val shown = list.filter { (it.optString("title") + " " + it.optString("body") + " " + it.optString("name")).contains(q, true) }
        if (shown.isEmpty()) Hint(if (list.isEmpty()) "Здесь пока пусто" else "Ничего не найдено")
        shown.forEach { i ->
            Group {
                Column(Modifier.fillMaxWidth().padding(14.dp)) {
                    Text(i.optString("title"), color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    i.optString("body").takeIf { it.isNotBlank() }?.let { RichText(it, c.text, 14, Modifier.padding(top = 4.dp)) }
                    i.optString("media_id").takeIf { it.isNotBlank() && it != "null" }?.let { m ->
                        Text("📎 " + i.optString("name"), color = c.accent, fontSize = 14.sp, modifier = Modifier.padding(top = 6.dp).clickable {
                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(repo.api.mediaUrl(m, false)))) }
                        })
                    }
                    Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(dayLabel(i.optLong("created")), color = c.muted, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        TextButton({ remove = i }) { Text("Удалить", color = c.danger, fontSize = 13.sp) }
                    }
                }
            }
        }
    }
    if (note) {
        var title by remember { mutableStateOf("") }
        var body by remember { mutableStateOf("") }
        AlertDialog(onDismissRequest = { note = false }, containerColor = MenuBg,
            title = { Text("Новая заметка", color = c.text) },
            text = { Column { InputField("Название", title, { title = it.take(120) }); InputField("Текст или ссылка", body, { body = it.take(30000) }, singleLine = false) } },
            confirmButton = { TextButton({ note = false; scope.act(context, "Сохранено") { repo.api.call("/cloud", "POST", JSONObject().put("title", title.ifBlank { "Заметка" }).put("body", body)); tick++ } }, enabled = body.isNotBlank()) { Text("Сохранить", color = c.accent) } },
            dismissButton = { TextButton({ note = false }) { Text("Отмена", color = c.muted) } })
    }
    remove?.let { i ->
        AlertDialog(onDismissRequest = { remove = null }, containerColor = MenuBg,
            title = { Text("Удалить запись из Cloud?", color = c.text) },
            confirmButton = { TextButton({ remove = null; scope.act(context) { repo.api.call("/cloud", "DELETE", JSONObject().put("id", i.getString("id"))); tick++ } }) { Text("Удалить", color = c.danger) } },
            dismissButton = { TextButton({ remove = null }) { Text("Отмена", color = c.muted) } })
    }
}

// ---------- администрирование (public/promos.js, server/admin.js, vip.js, promos.js, official.js) ----------

private fun size(b: Long) = when { b >= 1_000_000_000 -> "%.2f ГБ".format(b / 1e9); b >= 1_000_000 -> "%.1f МБ".format(b / 1e6); else -> "${b / 1000} КБ" }
private val TrafficLabels = mapOf("media" to "Фото и видео", "app" to "Загрузка приложения", "api" to "Сообщения и данные", "events" to "Живые обновления", "stickers" to "Стикеры")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AdminPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var access by remember { mutableStateOf<Boolean?>(null) }
    var traffic by remember { mutableStateOf<JSONObject?>(null) }
    var page by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        runCatching { repo.api.obj("/admin/access").optBoolean("admin") }.onSuccess { access = it }.onFailure { error = humanError(it) }
        if (access == true) traffic = runCatching { repo.api.obj("/admin/traffic") }.getOrNull()
    }
    when (page) {
        "promos" -> { PromoAdminPage { page = null }; return }
        "vip" -> { VipAdminPage { page = null }; return }
        "reports" -> { AdminListPage("Жалобы пользователей", "/admin/reports", { page = null }) { r -> r.optString("target") + ": " + r.optString("reason") to "От " + r.optString("reporter") + " · " + listTime(r.optLong("created")) }; return }
        "stickers" -> { AdminListPage("Жалобы на стикеры", "/admin/packs", { page = null }) { r -> (r.optString("pack_id").ifBlank { r.optString("pack") }) + ": " + r.optString("reason") to listTime(r.optLong("created")) }; return }
    }
    SettingsPageFrame("Администрирование", onClose) {
        val a = access
        if (a == null) { LoadingBox(error) {}; return@SettingsPageFrame }
        if (!a) { Hint("Нет доступа к администрированию. Управление Cipherion доступно только владельцу."); return@SettingsPageFrame }
        val t = traffic
        Caption("Трафик за месяц")
        Group {
            if (t == null) Hint("Не удалось загрузить данные о трафике.")
            else Column(Modifier.padding(16.dp)) {
                val percent = t.optInt("percent")
                Text(size(t.optLong("bytes")) + " из " + size(t.optLong("limit")) + " · " + percent + "%", color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                LinearProgressIndicator({ (percent.coerceIn(0, 100)) / 100f }, Modifier.fillMaxWidth().padding(vertical = 8.dp), color = if (percent >= 90) c.danger else c.accent)
                val runsOut = t.optLong("runsOutAt", 0)
                Text(when {
                    runsOut > 0 -> "⚠️ При таком расходе лимит закончится примерно " + dayLabel(runsOut) + "."
                    !t.isNull("projected") && t.has("projected") -> "Прогноз на месяц: " + size(t.optLong("projected")) + " — в пределах лимита."
                    else -> "Прогноз появится через несколько часов работы."
                }, color = c.muted, fontSize = 13.sp)
                t.optJSONArray("categories").objects().forEach { cat ->
                    Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                        Text(TrafficLabels[cat.optString("category")] ?: cat.optString("category"), color = c.text, fontSize = 13.sp, modifier = Modifier.weight(1f))
                        Text(size(cat.optLong("bytes")), color = c.muted, fontSize = 13.sp)
                    }
                }
                Text("Лимит обновится " + dayLabel(t.optLong("resetsAt")) + ". Счётчик приблизительный: точные данные — в панели хостинга.", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
            }
        }
        Caption("Управление")
        Group {
            NavRow("VIP → Промокоды") { page = "promos" }
            RowDivider(); NavRow("Выдать или отозвать VIP, журнал") { page = "vip" }
            RowDivider(); NavRow("Жалобы пользователей") { page = "reports" }
            RowDivider(); NavRow("Жалобы на стикеры") { page = "stickers" }
        }
        Caption("Объявление всем пользователям")
        var text by remember { mutableStateOf("") }
        InputField(null, text, { text = it.take(4000) }, "Текст от официального аккаунта Cipherion", singleLine = false)
        PrimaryButton("Отправить всем", enabled = text.isNotBlank()) {
            scope.act(context) { val r = repo.api.obj("/admin/announce", "POST", JSONObject().put("text", text.trim())); text = ""; toastText(context, "Отправлено: " + r.optInt("sent")) }
        }
        Caption("Подтверждение аккаунта (галочка)")
        UserSearch(emptySet(), {}) { u ->
            scope.act(context, "@" + u.username + " подтверждён") { repo.api.call("/admin/verify", "POST", JSONObject().put("user", u.id)) }
        }
        Hint("Найдите пользователя и нажмите «Добавить», чтобы поставить отметку. Снять её можно на странице «Выдать или отозвать VIP».")
    }
}

@Composable
private fun AdminListPage(title: String, path: String, onClose: () -> Unit, line: (JSONObject) -> Pair<String, String>) {
    val c = LocalCipher.current
    var rows by remember { mutableStateOf<List<JSONObject>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(path) { runCatching { CipherionApp.repo.api.arr(path).objects() }.onSuccess { rows = it }.onFailure { error = humanError(it) } }
    SettingsPageFrame(title, onClose) {
        val list = rows
        if (list == null) { LoadingBox(error) {}; return@SettingsPageFrame }
        if (list.isEmpty()) Hint("Записей нет")
        Group {
            list.forEachIndexed { i, r ->
                if (i > 0) RowDivider()
                val (a, b) = line(r)
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 9.dp)) {
                    Text(a, color = c.text, fontSize = 14.sp)
                    Text(b, color = c.muted, fontSize = 12.sp)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun VipAdminPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var target by remember { mutableStateOf<io.cipherion.app.data.User?>(null) }
    var days by remember { mutableIntStateOf(30) }
    LaunchedEffect(tick) { data = runCatching { repo.api.obj("/admin/vip") }.getOrNull() }
    SettingsPageFrame("Управление VIP", onClose) {
        Caption("Пользователь")
        val t = target
        if (t == null) UserSearch(emptySet(), {}) { target = it }
        else {
            Group { NavRow(t.name, "Сменить", "@" + t.username) { target = null } }
            Caption("Срок")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf(7 to "7 дней", 30 to "30 дней", 90 to "3 месяца", 365 to "1 год", 0 to "Навсегда").forEach { (d, label) -> Chip(label, days == d) { days = d } }
            }
            PrimaryButton("Выдать VIP") {
                scope.act(context, "VIP выдан") { repo.api.call("/admin/vip/grant", "POST", JSONObject().put("user", t.id).apply { if (days == 0) put("lifetime", true) else put("days", days) }); tick++ }
            }
            PrimaryButton("Отозвать VIP", danger = true) { scope.act(context, "VIP отозван") { repo.api.call("/admin/vip/revoke", "POST", JSONObject().put("user", t.id)); tick++ } }
            PrimaryButton("Снять отметку подтверждения", danger = true) { scope.act(context, "Отметка снята") { repo.api.call("/admin/verify", "DELETE", JSONObject().put("user", t.id)) } }
        }
        val d = data ?: return@SettingsPageFrame
        Caption("Выданные VIP")
        Group {
            d.optJSONArray("grants").objects().take(100).forEachIndexed { i, g ->
                if (i > 0) RowDivider()
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                    Text("@" + g.optString("username") + (if (g.optInt("revoked") == 1) " · отозван" else ""), color = c.text, fontSize = 14.sp)
                    Text(g.optString("source") + " · " + (if (g.isNull("expires")) "бессрочно" else "до " + dayLabel(g.optLong("expires"))), color = c.muted, fontSize = 12.sp)
                }
            }
        }
        Caption("Журнал администратора")
        Group {
            d.optJSONArray("audit").objects().take(100).forEachIndexed { i, a ->
                if (i > 0) RowDivider()
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                    Text(a.optString("action") + " · " + a.optString("target"), color = c.text, fontSize = 13.sp)
                    Text(listTime(a.optLong("created")), color = c.muted, fontSize = 12.sp)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PromoAdminPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var codes by remember { mutableStateOf<List<JSONObject>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var editing by remember { mutableStateOf<JSONObject?>(null) }
    var creating by remember { mutableStateOf(false) }
    var users by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(tick) { runCatching { repo.api.arr("/admin/vip/promos").objects() }.onSuccess { codes = it; error = null }.onFailure { error = humanError(it) } }
    if (creating || editing != null) { PromoEditor(editing) { creating = false; editing = null; tick++ }; return }
    SettingsPageFrame("VIP → Промокоды", onClose) {
        val list = codes
        if (list == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        PrimaryButton("Создать промокод") { creating = true }
        list.forEach { p ->
            Group {
                Column(Modifier.fillMaxWidth().padding(14.dp)) {
                    Text(p.optString("code"), color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Text(listOfNotNull(p.optString("name").ifBlank { null }, if (p.optInt("enabled", 1) == 1) null else "Выключен").joinToString(" · "), color = c.muted, fontSize = 12.sp)
                    Text("Использовано " + p.optJSONArray("redemptions").objects().size + " · осталось " + p.optInt("remaining") + " · " +
                        (if (p.isNull("ends") || p.optLong("ends") == 0L) "без окончания" else "до " + listTime(p.optLong("ends"))), color = c.muted, fontSize = 12.sp)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 8.dp)) {
                        Chip("Изменить") { editing = p }
                        Chip("Копировать") { copyText(context, p.optString("code"), "Код скопирован") }
                        Chip(if (p.optInt("enabled", 1) == 1) "Выключить" else "Включить") {
                            scope.act(context) { repo.api.call("/admin/vip/promo", "PATCH", JSONObject().put("code", p.getString("code")).put("enabled", p.optInt("enabled", 1) != 1)); tick++ }
                        }
                        Chip("Активировали") { users = p }
                        Chip("Удалить") { scope.act(context, "Промокод удалён") { repo.api.call("/admin/vip/promo", "DELETE", JSONObject().put("code", p.getString("code"))); tick++ } }
                    }
                }
            }
        }
    }
    users?.let { p ->
        AlertDialog(onDismissRequest = { users = null }, containerColor = MenuBg,
            title = { Text("Активировали " + p.optString("code"), color = c.text) },
            text = {
                val rs = p.optJSONArray("redemptions").objects()
                Column { if (rs.isEmpty()) Text("Ещё нет активаций", color = c.muted); rs.forEach { r -> Text("@" + r.optString("username") + " · " + (if (r.optLong("created") > 0) listTime(r.optLong("created")) else "до обновления"), color = c.text, fontSize = 13.sp) } }
            },
            confirmButton = { TextButton({ users = null }) { Text("Закрыть", color = c.muted) } })
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PromoEditor(p: JSONObject?, onDone: () -> Unit) {
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(p?.optString("name").orEmpty()) }
    var code by remember { mutableStateOf(p?.optString("code").orEmpty()) }
    var days by remember { mutableIntStateOf(p?.optInt("days", 30) ?: 30) }
    var lifetime by remember { mutableStateOf((p?.optInt("lifetime") ?: 0) == 1) }
    var uses by remember { mutableStateOf((p?.optInt("remaining", 100) ?: 100).toString()) }
    var enabled by remember { mutableStateOf((p?.optInt("enabled", 1) ?: 1) == 1) }
    var allowed by remember { mutableStateOf(p?.optJSONArray("allowed")?.let { a -> (0 until a.length()).joinToString(", ") { a.optString(it) } }.orEmpty()) }
    var description by remember { mutableStateOf(p?.optString("description").orEmpty()) }
    var endDays by remember { mutableStateOf("") }
    SettingsPageFrame(if (p == null) "Создать промокод" else "Изменить промокод", onDone) {
        InputField("Название", name, { name = it.take(80) })
        InputField("Код (пусто — случайный защищённый код)", code, { if (p == null) code = it.uppercase().filter { ch -> ch.isLetterOrDigit() || ch == '-' }.take(40) })
        Caption("Срок VIP")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(1 to "1 день", 7 to "7 дней", 30 to "30 дней", 90 to "3 месяца", 180 to "6 месяцев", 365 to "1 год").forEach { (d, t) -> Chip(t, days == d && !lifetime) { days = d; lifetime = false } }
            Chip("Навсегда", lifetime) { lifetime = !lifetime }
        }
        InputField("Осталось доступных активаций", uses, { uses = it.filter(Char::isDigit).take(5) })
        InputField("Код действует ещё (дней, пусто — без окончания)", endDays, { endDays = it.filter(Char::isDigit).take(4) })
        InputField("Только для ID аккаунтов (через запятую)", allowed, { allowed = it }, singleLine = false)
        InputField("Описание", description, { description = it.take(500) }, singleLine = false)
        Group { ToggleRow("Активен", enabled) { enabled = it } }
        Hint("Награда — VIP. Каждый аккаунт может активировать код один раз. Все проверки выполняет сервер.")
        PrimaryButton("Сохранить") {
            scope.act(context, "Сохранено") {
                val body = JSONObject().put("name", name).put("days", days).put("uses", uses.toIntOrNull() ?: 0).put("lifetime", lifetime).put("enabled", enabled)
                    .put("description", description).put("allowed", JSONArray(allowed.split(",").map { it.trim() }.filter { it.isNotEmpty() }))
                    .put("starts", p?.optLong("starts") ?: 0)
                endDays.toIntOrNull()?.let { body.put("ends", System.currentTimeMillis() + it * 86_400_000L) } ?: run { if (p == null) body.put("ends", JSONObject.NULL) }
                if (code.isNotBlank()) body.put("code", code)
                repo.api.call("/admin/vip/promo", if (p == null) "POST" else "PATCH", body)
                onDone()
            }
        }
    }
}
