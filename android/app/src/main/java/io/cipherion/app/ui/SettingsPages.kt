package io.cipherion.app.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.BuildConfig
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.featuredMiniApps
import io.cipherion.app.data.launchMiniApp
import io.cipherion.app.data.Story
import io.cipherion.app.data.User
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/*
 * Разделы настроек сайта (public/settings.js → sections) нативными экранами:
 * конфиденциальность, уведомления, чаты, папки, оформление, обои, данные, язык,
 * истории, AI, боты, VIP, о приложении. Данные и запросы — те же, что у веб-версии.
 */

// ---------- общие элементы ----------

@Composable
internal fun SettingsPageFrame(title: String, onBack: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val c = LocalCipher.current
    BackHandler(onBack = onBack)
    Column(Modifier.fillMaxSize().ambient(c).statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(42.dp).glass(CircleShape, c).clickable(onClick = onBack), contentAlignment = Alignment.Center) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = c.text) }
            Text(title, color = c.text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 14.dp))
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 32.dp), content = content)
    }
}

@Composable
internal fun Caption(text: String) {
    val c = LocalCipher.current
    Text(text.uppercase(), color = c.muted, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, letterSpacing = .6.sp, modifier = Modifier.padding(start = 6.dp, top = 18.dp, bottom = 6.dp))
}

@Composable
internal fun Hint(text: String) {
    val c = LocalCipher.current
    Text(text, color = c.muted, fontSize = 12.5.sp, lineHeight = 17.sp, modifier = Modifier.padding(start = 6.dp, end = 6.dp, top = 8.dp))
}

@Composable
internal fun Group(content: @Composable ColumnScope.() -> Unit) {
    val c = LocalCipher.current
    Column(Modifier.fillMaxWidth().glass(RoundedCornerShape(18.dp), c, shadow = false).padding(vertical = 4.dp), content = content)
}

@Composable
internal fun NavRow(title: String, value: String? = null, detail: String? = null, danger: Boolean = false, onClick: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().heightIn(min = 50.dp).clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, color = if (danger) c.danger else c.text, fontSize = 15.sp)
            detail?.let { Text(it, color = c.muted, fontSize = 12.sp, lineHeight = 16.sp) }
        }
        value?.let { Text(it, color = c.muted, fontSize = 14.sp, modifier = Modifier.padding(start = 8.dp)) }
        if (!danger) Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = c.muted)
    }
}

@Composable
internal fun ToggleRow(title: String, checked: Boolean, detail: String? = null, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().heightIn(min = 50.dp).clickable(enabled = enabled) { onChange(!checked) }.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = 10.dp)) {
            Text(title, color = c.text, fontSize = 15.sp)
            detail?.let { Text(it, color = c.muted, fontSize = 12.sp, lineHeight = 16.sp) }
        }
        Switch(checked, onChange, enabled = enabled, colors = SwitchDefaults.colors(checkedThumbColor = c.onAccent, checkedTrackColor = c.accent, uncheckedTrackColor = c.text.copy(alpha = .1f), uncheckedBorderColor = c.line))
    }
}

@Composable
internal fun RadioRow(title: String, selected: Boolean, detail: String? = null, onClick: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(22.dp).clip(CircleShape).border(2.dp, if (selected) c.accent else c.muted, CircleShape), contentAlignment = Alignment.Center) {
            if (selected) Box(Modifier.size(12.dp).clip(CircleShape).background(c.accent))
        }
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(title, color = c.text, fontSize = 15.sp)
            detail?.let { Text(it, color = c.muted, fontSize = 12.sp) }
        }
    }
}

@Composable
internal fun RowDivider() {
    val c = LocalCipher.current
    Box(Modifier.padding(start = 16.dp).fillMaxWidth().height(1.dp).background(c.line))
}

@Composable
internal fun InputField(label: String?, value: String, onChange: (String) -> Unit, placeholder: String = "", singleLine: Boolean = true, modifier: Modifier = Modifier) {
    val c = LocalCipher.current
    Column(modifier.fillMaxWidth().padding(top = 8.dp)) {
        label?.let { Text(it, color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(start = 4.dp, bottom = 4.dp)) }
        Box(Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .06f)).border(1.dp, c.line, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp, vertical = 12.dp)) {
            if (value.isEmpty()) Text(placeholder, color = c.muted, fontSize = 15.sp)
            BasicTextField(value, onChange, singleLine = singleLine, maxLines = if (singleLine) 1 else 5, textStyle = TextStyle(color = c.text, fontSize = 15.sp), cursorBrush = SolidColor(c.accent), modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
internal fun PrimaryButton(text: String, enabled: Boolean = true, danger: Boolean = false, onClick: () -> Unit) {
    val c = LocalCipher.current
    Box(Modifier.padding(top = 14.dp).fillMaxWidth().height(48.dp).clip(RoundedCornerShape(16.dp))
        .background(if (danger) c.danger.copy(alpha = .14f) else if (enabled) c.accent else c.text.copy(alpha = .08f))
        .clickable(enabled = enabled, onClick = onClick), contentAlignment = Alignment.Center) {
        Text(text, color = if (danger) c.danger else if (enabled) c.onAccent else c.muted, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
internal fun Chip(text: String, selected: Boolean = false, onClick: () -> Unit) {
    val c = LocalCipher.current
    Text(text, color = if (selected) c.onAccent else c.text, fontSize = 13.sp, fontWeight = FontWeight.Medium,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(if (selected) c.accent else c.text.copy(alpha = .08f)).clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 7.dp))
}

@Composable
internal fun PersonLine(u: User, action: String?, onAction: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Avatar(u.name, u.avatar, 40.dp)
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(u.name, color = c.text, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(u.username?.let { "@$it" } ?: "", color = c.muted, fontSize = 12.sp)
        }
        if (action != null) Chip(action, onClick = onAction)
    }
}

@Composable
internal fun LoadingBox(error: String?, retry: () -> Unit) {
    val c = LocalCipher.current
    Box(Modifier.fillMaxWidth().padding(top = 60.dp), contentAlignment = Alignment.Center) {
        if (error == null) CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp)
        else Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(error, color = c.danger, textAlign = TextAlign.Center)
            TextButton(retry) { Text("Повторить", color = c.accent) }
        }
    }
}

private fun users(a: JSONArray?): List<User> = a?.let { (0 until it.length()).mapNotNull { i -> User.parse(it.optJSONObject(i)) } }.orEmpty()
private fun strings(a: JSONArray?): List<String> = a?.let { (0 until it.length()).map { i -> it.optString(i) } }.orEmpty()

/** Действие с уведомлением об ошибке, как guard() на сайте. */
internal fun CoroutineScope.act(context: Context, ok: String? = null, block: suspend () -> Unit) = launch {
    runCatching { block() }.onSuccess { ok?.let { toastText(context, it) } }.onFailure { toastText(context, humanError(it)) }
}

internal fun openSite(context: Context) = context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(CipherionApp.repo.api.origin + "/")))

internal fun copyText(context: Context, text: String, label: String) {
    (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText(label, text))
    toastText(context, "Скопировано")
}

/** Изменение одной настройки аккаунта (PATCH /me {settings}). */
private fun CoroutineScope.setting(context: Context, change: (JSONObject) -> Unit) = act(context) { CipherionApp.repo.updateSettings(change) }

/** Раздел настроек по ключу из sections в public/settings.js. */
@Composable
fun SettingsSection(key: String, onClose: () -> Unit) {
    when (key) {
        "notifications" -> NotificationsPage(onClose)
        "privacy" -> PrivacyPage(onClose)
        "chats" -> ChatsPrefsPage(onClose)
        "folders" -> FoldersPage(onClose)
        "appearance" -> AppearancePage(onClose)
        "wallpapers" -> WallpapersPage(onClose)
        "storage" -> StoragePage(onClose)
        "language" -> SettingsPageFrame("Язык", onClose) {
            Spacer(Modifier.height(8.dp))
            Group { RadioRow("Русский", true, "Язык интерфейса") {} }
            Hint("Сейчас интерфейс Cipherion доступен на русском языке.")
        }
        "story-archive" -> StoryArchivePage(onClose)
        "story-settings" -> StorySettingsPage(onClose)
        "ai" -> AiSettingsPage(onClose)
        "bots" -> BotsPage(onClose)
        "vip" -> VipPage(onClose)
        "accounts" -> AccountsSwitcherPage(onClose)
        "growth" -> GrowthPage(onClose)
        "passcode" -> PasscodePage(onClose)
        "history" -> HistoryTransferPage(onClose)
        "stickers" -> StickerStudioPage(onClose)
        "studio" -> ProfileStudioPage(onClose)
        "seasons" -> SeasonsPage(onClose)
        "family" -> FamilyPage(onClose)
        "admin-access" -> AdminPage(onClose)
        "about" -> AboutPage(onClose)
        else -> onClose()
    }
}

@Composable
private fun SitePage(title: String, text: String, onClose: () -> Unit) {
    val context = LocalContext.current
    SettingsPageFrame(title, onClose) {
        Spacer(Modifier.height(8.dp))
        Group { Text(text, color = LocalCipher.current.text, fontSize = 14.sp, lineHeight = 20.sp, modifier = Modifier.padding(16.dp)) }
        PrimaryButton("Открыть на сайте") { openSite(context) }
    }
}

// ---------- уведомления (public/notifications.js) ----------

private val NotificationKeys = listOf("direct" to "Личные сообщения", "group" to "Группы", "channel" to "Каналы", "calls" to "Звонки", "reactions" to "Реакции", "mentions" to "Упоминания",
    "showText" to "Показывать текст", "showName" to "Показывать имя", "sound" to "Звук", "vibration" to "Вибрация")

@Composable
private fun NotificationsPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var prefs by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    LaunchedEffect(tick) { runCatching { repo.api.obj("/notification-settings") }.onSuccess { prefs = it; error = null }.onFailure { error = humanError(it) } }
    SettingsPageFrame("Уведомления и звуки", onClose) {
        val p = prefs
        if (p == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Caption("Когда приложение закрыто")
        var keep by remember { mutableStateOf(io.cipherion.app.data.KeepAliveService.enabled(context)) }
        Group {
            ToggleRow("Получать сообщения в фоне", keep, "Приложение держит соединение с сервером и показывает уведомления, даже когда закрыто. Немного расходует заряд.") { on ->
                keep = on; io.cipherion.app.data.KeepAliveService.set(context, on)
            }
            if (keep && android.os.Build.VERSION.SDK_INT >= 23) {
                RowDivider()
                NavRow("Не ограничивать в фоне", detail = "Разрешите Cipherion работать без ограничений батареи, чтобы система не закрывала соединение") {
                    runCatching { context.startActivity(android.content.Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
                }
            }
        }
        Caption("Что присылать")
        Group {
            NotificationKeys.take(6).forEach { (k, t) ->
                ToggleRow(t, p.optBoolean(k)) { on -> prefs = JSONObject(p.toString()).put(k, on); scope.act(context) { prefs = repo.api.obj("/notification-settings", "PATCH", JSONObject().put(k, on)) } }
            }
        }
        Caption("Вид уведомления")
        Group {
            NotificationKeys.drop(6).forEach { (k, t) ->
                ToggleRow(t, p.optBoolean(k)) { on -> prefs = JSONObject(p.toString()).put(k, on); scope.act(context) { prefs = repo.api.obj("/notification-settings", "PATCH", JSONObject().put(k, on)) } }
            }
        }
        Hint("Настройки общие с сайтом. Звук и вибрацию системных уведомлений также регулируют настройки устройства.")
        Spacer(Modifier.height(10.dp))
        Group {
            NavRow("Системные настройки уведомлений", detail = "Звук, вибрация и показ на экране блокировки") {
                context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
            }
        }
    }
}

// ---------- конфиденциальность (public/privacy.js) ----------

private val PrivacyLabels = linkedMapOf("activity" to "Время захода и статус «В сети»", "email" to "Электронная почта", "phone" to "Номер телефона", "phoneDiscovery" to "Поиск по номеру",
    "avatar" to "Фото и обложка", "bio" to "О себе", "birthday" to "Дата рождения", "status" to "Статус профиля", "links" to "Ссылки", "calls" to "Кто может звонить",
    "p2p" to "Прямые соединения P2P", "groups" to "Добавление в группы", "messages" to "Личные сообщения")
private val PrivacyQuestions = mapOf("activity" to "Кто видит время моего последнего входа?", "email" to "Кто видит мою электронную почту?", "phone" to "Кто видит мой номер телефона?",
    "phoneDiscovery" to "Кто может найти меня по номеру?", "avatar" to "Кто видит мои фото и обложку?", "bio" to "Кто видит раздел «О себе»?", "birthday" to "Кто видит мою дату рождения?",
    "status" to "Кто видит мой статус профиля?", "links" to "Кто видит мои ссылки?", "calls" to "Кто может мне звонить?", "p2p" to "С кем звонки идут напрямую (P2P)?",
    "groups" to "Кто может добавлять меня в группы?", "messages" to "Кто может писать мне в личные сообщения?")
private val PrivacyHints = mapOf("activity" to "Кому разрешено, видят, что вы в сети, и точное время визита: «был(а) 5 минут назад». Остальные видят только «был(а) недавно».",
    "phoneDiscovery" to "Пользователи, у которых есть ваш номер, смогут найти вас по нему.",
    "p2p" to "Прямое соединение улучшает качество звонка, но собеседник может узнать ваш IP-адрес. Для остальных звонки идут через сервер.",
    "groups" to "Те, кому запрещено, не смогут добавить вас в группу или канал без вашего согласия.", "calls" to "Запрет действует и на голосовые, и на видеозвонки.")
private val PrivacyGroups = listOf("Профиль" to listOf("activity", "avatar", "bio", "birthday", "status", "links"), "Контактные данные" to listOf("phone", "phoneDiscovery", "email"),
    "Общение" to listOf("messages", "calls", "p2p", "groups"))
private val Audiences = listOf("everyone" to "Все", "contacts" to "Мои контакты", "nobody" to "Никто")
private val SecurityEvents = mapOf("2fa_disabled" to "Двухэтапная защита отключена", "2fa_enabled" to "Двухэтапная защита включена", "new_session" to "Вход с нового устройства",
    "privacy_updated" to "Изменены правила конфиденциальности", "private_profile_updated" to "Изменены личные данные", "recovery_code_used" to "Использован резервный код")

private fun people(n: Int) = "$n " + when { n % 10 == 1 && n % 100 != 11 -> "пользователь"; n % 10 in 2..4 && n % 100 !in 12..14 -> "пользователя"; else -> "пользователей" }

@Composable
private fun PrivacyPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var p by remember { mutableStateOf<JSONObject?>(null) }
    var contacts by remember { mutableStateOf<List<User>>(emptyList()) }
    var blocks by remember { mutableStateOf<List<User>>(emptyList()) }
    val known = remember { mutableStateMapOf<String, User>() }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    val stack = remember { mutableStateListOf<String>() }
    LaunchedEffect(tick) {
        runCatching {
            val rules = repo.api.obj("/privacy")
            contacts = users(repo.api.call("/contacts") as? JSONArray)
            blocks = users(repo.api.call("/blocks") as? JSONArray)
            (contacts + blocks).forEach { known[it.id] = it }
            rules
        }.onSuccess { p = it; error = null }.onFailure { error = humanError(it) }
    }
    fun save(next: JSONObject) = scope.act(context) { p = repo.api.obj("/privacy", "PATCH", next) }
    val back: () -> Unit = { if (stack.isEmpty()) onClose() else stack.removeAt(stack.lastIndex) }
    val page = stack.lastOrNull()
    val pr = p
    when {
        pr == null -> SettingsPageFrame("Конфиденциальность", onClose) { LoadingBox(error) { tick++ } }
        page == null -> SettingsPageFrame("Конфиденциальность", back) {
            val rules = pr.optJSONObject("rules") ?: JSONObject()
            Caption("Безопасность")
            Group {
                NavRow("Заблокированные", blocks.size.toString()) { stack += "blocked" }
                RowDivider()
                NavRow("Недавние события") { stack += "events" }
            }
            SecuritySection { stack += it }
            PrivacyGroups.forEach { (caption, keys) ->
                Caption(caption)
                Group {
                    keys.filter { rules.has(it) }.forEachIndexed { i, k ->
                        if (i > 0) RowDivider()
                        val r = rules.getJSONObject(k)
                        val allow = r.optJSONArray("allow")?.length() ?: 0
                        val deny = r.optJSONArray("deny")?.length() ?: 0
                        NavRow(PrivacyLabels[k] ?: k, Audiences.firstOrNull { it.first == r.optString("audience") }?.second.orEmpty() + (if (allow > 0) " (+$allow)" else "") + (if (deny > 0) " (−$deny)" else "")) { stack += "rule:$k" }
                    }
                }
            }
            Caption("Отчёты о прочтении")
            Group {
                ToggleRow("В личных чатах", pr.optBoolean("readDirect")) { save(JSONObject(pr.toString()).put("readDirect", it)) }
                ToggleRow("В группах", pr.optBoolean("readGroup")) { save(JSONObject(pr.toString()).put("readGroup", it)) }
            }
            Hint("Если выключить, собеседники не увидят, что вы прочитали сообщение, а вы — что прочитали они.")
            Caption("Контакты и данные")
            Group {
                NavRow("Мои контакты", contacts.size.toString()) { stack += "contacts" }
                RowDivider()
                NavRow("Телефон и дата рождения") { stack += "personal" }
            }
            Hint("«Мои контакты» — ваш список в Cipherion. Исключения важнее основного правила: «Никогда» сильнее «Всегда».")
        }
        page.startsWith("rule:") -> {
            val k = page.removePrefix("rule:")
            val r = pr.getJSONObject("rules").getJSONObject(k)
            val audience = r.optString("audience")
            SettingsPageFrame(PrivacyLabels[k] ?: k, back) {
                Caption(PrivacyQuestions[k] ?: "")
                Group {
                    Audiences.forEach { (v, t) ->
                        RadioRow(t, audience == v) { if (audience != v) { val next = JSONObject(pr.toString()); next.getJSONObject("rules").getJSONObject(k).put("audience", v); save(next) } }
                    }
                }
                PrivacyHints[k]?.let { Hint(it) }
                Caption("Исключения")
                Group {
                    val allow = r.optJSONArray("allow")?.length() ?: 0
                    val deny = r.optJSONArray("deny")?.length() ?: 0
                    if (audience != "everyone") NavRow("Всегда разрешать", if (allow > 0) people(allow) else "Добавить") { stack += "ex:$k:allow" }
                    if (audience != "nobody") NavRow("Никогда не разрешать", if (deny > 0) people(deny) else "Добавить") { stack += "ex:$k:deny" }
                }
                Hint("Исключения работают поверх основного правила — например, «Никто», но с разрешением для пары друзей.")
            }
        }
        page.startsWith("ex:") -> {
            val (_, k, kind) = page.split(":")
            val r = pr.getJSONObject("rules").getJSONObject(k)
            val list = strings(r.optJSONArray(kind))
            fun change(id: String, add: Boolean) {
                val next = JSONObject(pr.toString())
                val nr = next.getJSONObject("rules").getJSONObject(k)
                val other = if (kind == "allow") "deny" else "allow"
                if (add) {
                    nr.put(other, JSONArray(strings(nr.optJSONArray(other)).filter { it != id }))
                    nr.put(kind, JSONArray((strings(nr.optJSONArray(kind)) + id).distinct()))
                } else nr.put(kind, JSONArray(strings(nr.optJSONArray(kind)).filter { it != id }))
                save(next)
            }
            SettingsPageFrame(if (kind == "allow") "Всегда разрешать" else "Никогда не разрешать", back) {
                Hint((PrivacyLabels[k] ?: k) + ": " + if (kind == "allow") "эти люди получат доступ независимо от основного правила." else "эти люди не получат доступ, даже если правило разрешает.")
                UserSearch(exclude = list.toSet(), onFound = { it.forEach { u -> known[u.id] = u } }) { u -> change(u.id, true) }
                Caption(if (list.isEmpty()) "Список пуст" else people(list.size))
                if (list.isNotEmpty()) Group { list.forEach { id -> PersonLine(known[id] ?: User(id, null, "Пользователь", null), "Убрать") { change(id, false) } } }
                val suggest = contacts.filter { it.id !in list }
                if (suggest.isNotEmpty()) {
                    Caption("Из контактов")
                    Group { suggest.forEach { u -> PersonLine(u, "Добавить") { change(u.id, true) } } }
                }
            }
        }
        page == "passkeys" -> PasskeysPage(back)
        page == "passcode" -> PasscodePage(back)
        page == "blocked" -> SettingsPageFrame("Заблокированные", back) {
            Spacer(Modifier.height(8.dp))
            Group {
                if (blocks.isEmpty()) Hint("Вы никого не заблокировали.")
                blocks.forEach { u -> PersonLine(u, "Разблокировать") { scope.act(context, "Пользователь разблокирован") { repo.api.call("/blocks", "DELETE", JSONObject().put("target", u.id)); blocks = blocks.filter { it.id != u.id } } } }
            }
            Hint("Заблокированные пользователи не могут писать вам, звонить и видеть ваши истории. Заблокировать человека можно в его профиле.")
        }
        page == "contacts" -> SettingsPageFrame("Мои контакты", back) {
            UserSearch(exclude = contacts.map { it.id }.toSet(), onFound = {}) { u ->
                scope.act(context, "Добавлено в контакты") { repo.api.call("/contacts", "POST", JSONObject().put("target", u.id)); contacts = contacts + u; known[u.id] = u }
            }
            Caption("Контакты (${contacts.size})")
            Group {
                if (contacts.isEmpty()) Hint("Добавьте людей, чтобы использовать правило «Мои контакты».")
                contacts.forEach { u -> PersonLine(u, "Убрать") { scope.act(context) { repo.api.call("/contacts", "DELETE", JSONObject().put("target", u.id)); contacts = contacts.filter { it.id != u.id } } } }
            }
        }
        page == "personal" -> {
            var phone by remember { mutableStateOf("") }
            var birthday by remember { mutableStateOf("") }
            SettingsPageFrame("Телефон и дата рождения", back) {
                InputField("Номер телефона", phone, { if (it.length <= 20) phone = it.filter { ch -> ch.isDigit() || ch == '+' } }, "+79990000000")
                InputField("Дата рождения (ГГГГ-ММ-ДД)", birthday, { if (it.length <= 10) birthday = it.filter { ch -> ch.isDigit() || ch == '-' } }, "2000-01-31")
                PrimaryButton("Сохранить", enabled = phone.isNotBlank() || Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(birthday)) {
                    val fields = JSONObject()
                    if (phone.isNotBlank()) fields.put("phone", phone.trim())
                    if (Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(birthday)) fields.put("birthday", birthday)
                    scope.act(context, "Сохранено") { repo.api.call("/privacy/profile", "PATCH", fields) }
                }
                Hint("Кто увидит эти данные, задаётся правилами «Номер телефона» и «Дата рождения». Вход по номеру пока не поддерживается.")
            }
        }
        page == "events" -> {
            var list by remember { mutableStateOf<JSONArray?>(null) }
            LaunchedEffect(Unit) { list = runCatching { repo.api.call("/security/events") as? JSONArray }.getOrNull() ?: JSONArray() }
            SettingsPageFrame("Недавние события", back) {
                val l = list
                if (l == null) { LoadingBox(null) {}; return@SettingsPageFrame }
                Spacer(Modifier.height(8.dp))
                Group {
                    if (l.length() == 0) Hint("Событий пока нет")
                    for (i in 0 until l.length()) {
                        val e = l.getJSONObject(i)
                        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 9.dp)) {
                            Text(SecurityEvents[e.optString("action")] ?: e.optString("action"), color = LocalCipher.current.text, fontSize = 15.sp)
                            Text(dayLabel(e.optLong("created")) + ", " + time(e.optLong("created")), color = LocalCipher.current.muted, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

/** Поиск людей по имени или @username (GET /users?q=). */
@Composable
internal fun UserSearch(exclude: Set<String>, onFound: (List<User>) -> Unit, onPick: (User) -> Unit) {
    val c = LocalCipher.current
    var q by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<List<User>>(emptyList()) }
    LaunchedEffect(q) {
        if (q.trim().length < 2) { found = emptyList(); return@LaunchedEffect }
        delay(250)
        found = runCatching { CipherionApp.repo.searchUsers(q.trim()) }.getOrDefault(emptyList()).also(onFound)
    }
    Row(Modifier.padding(top = 12.dp).fillMaxWidth().height(44.dp).clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .06f)).border(1.dp, c.line, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Outlined.Search, null, tint = c.muted, modifier = Modifier.size(18.dp))
        Box(Modifier.weight(1f).padding(start = 10.dp)) {
            if (q.isEmpty()) Text("Поиск по имени или @username", color = c.muted, fontSize = 14.sp)
            BasicTextField(q, { q = it }, singleLine = true, textStyle = TextStyle(color = c.text, fontSize = 14.sp), cursorBrush = SolidColor(c.accent), modifier = Modifier.fillMaxWidth())
        }
    }
    val fresh = found.filter { it.id !in exclude && it.id != CipherionApp.repo.me?.id }
    if (q.trim().length >= 2) {
        Spacer(Modifier.height(8.dp))
        Group {
            if (fresh.isEmpty()) Hint("Никого не найдено")
            fresh.forEach { u -> PersonLine(u, "Добавить") { onPick(u) } }
        }
    }
}

// ---------- чаты ----------

private val TranslateLanguages = listOf("Русский", "Английский", "Украинский", "Казахский", "Немецкий", "Французский", "Испанский", "Турецкий", "Китайский")

@Composable
private fun ChatsPrefsPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val s by repo.settings.collectAsState()
    var languages by remember { mutableStateOf(false) }
    SettingsPageFrame("Чаты", onClose) {
        Spacer(Modifier.height(8.dp))
        Group {
            ToggleRow("Отправлять по Enter", s.optBoolean("enter", true), "С физической клавиатуры; Shift + Enter добавляет новую строку") { on -> scope.setting(context) { it.put("enter", on) } }
            ToggleRow("Превью ссылок", s.optBoolean("linkPreviews", true), "Карточку собирает сервер Cipherion, поэтому сайт не узнаёт ваш адрес. Сам сервер при этом видит ссылку.") { on -> scope.setting(context) { it.put("linkPreviews", on) } }
            ToggleRow("Анимации интерфейса", s.optBoolean("animations", true)) { on -> scope.setting(context) { it.put("animations", on) } }
            ToggleRow("Эффекты профиля", s.optBoolean("profileEffects", true)) { on -> scope.setting(context) { it.put("profileEffects", on) } }
            ToggleRow("Кнопка «Перевести»", s.optBoolean("translateChip", true), "Под сообщениями на другом языке, когда включён AI-помощник") { on -> scope.setting(context) { it.put("translateChip", on) } }
            RowDivider()
            NavRow("Переводить на", s.optString("translateTo").ifBlank { "Русский" }) { languages = true }
        }
        Hint("Закрепление и уведомления отдельного чата доступны в меню ⋯ его заголовка. Настройки общие с сайтом.")
    }
    if (languages) AlertDialog(onDismissRequest = { languages = false }, containerColor = MenuBg,
        title = { Text("Переводить на", color = LocalCipher.current.text) },
        text = { Column(Modifier.verticalScroll(rememberScrollState())) { TranslateLanguages.forEach { l -> RadioRow(l, (s.optString("translateTo").ifBlank { "Русский" }) == l) { languages = false; scope.setting(context) { it.put("translateTo", l) } } } } },
        confirmButton = {})
}

// ---------- папки (public/folders.js) ----------

internal val FolderTypes = listOf("direct" to "Личные чаты", "group" to "Группы", "channel" to "Каналы", "bot" to "Боты")
private class Preset(val title: String, val emoji: String, val types: List<String>, val unread: Boolean = false)
private val FolderPresets = listOf(Preset("Личные", "👤", listOf("direct")), Preset("Работа", "💼", emptyList()), Preset("Группы", "👥", listOf("group")),
    Preset("Каналы", "📢", listOf("channel")), Preset("Боты", "🤖", listOf("bot")), Preset("Новые", "🔔", listOf("direct", "group", "channel", "bot"), true))

internal fun chatType(c: io.cipherion.app.data.Chat, me: String) = when {
    c.kind == "direct" && c.members.any { it.user.id != me && it.user.bot } -> "bot"
    c.kind == "saved" -> "direct"
    else -> c.kind
}

/** inFolder() из folders.js. */
internal fun inFolder(c: io.cipherion.app.data.Chat, f: JSONObject, me: String): Boolean {
    if (c.id in strings(f.optJSONArray("exclude"))) return false
    if (c.id in strings(f.optJSONArray("chats"))) return true
    if (chatType(c, me) !in strings(f.optJSONArray("types"))) return false
    return !f.optBoolean("unread") || c.unread > 0 || c.mentions > 0
}

internal fun folders(settings: JSONObject): List<JSONObject> = settings.optJSONArray("folders")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()

private fun newId() = (1..8).map { "abcdefghijklmnopqrstuvwxyz0123456789".random() }.joinToString("")

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FoldersPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val s by repo.settings.collectAsState()
    val chats by repo.chats.collectAsState()
    val me = repo.me?.id ?: ""
    var editing by remember { mutableStateOf<Pair<JSONObject, Boolean>?>(null) }
    val list = folders(s)
    fun persist(next: List<JSONObject>) = scope.setting(context) { it.put("folders", JSONArray(next.map { f -> JSONObject(f.toString()) })) }
    editing?.let { (f, fresh) -> FolderEditor(f, fresh, onBack = { editing = null }) { saved, delete ->
        editing = null
        persist(if (delete) list.filter { it.optString("id") != f.optString("id") } else if (fresh) list + saved else list.map { if (it.optString("id") == f.optString("id")) saved else it })
    }; return }
    SettingsPageFrame("Папки чатов", onClose) {
        Hint("Папки делят список чатов на вкладки. Они одинаковы на всех ваших устройствах.")
        Spacer(Modifier.height(10.dp))
        Group {
            if (list.isEmpty()) Hint("Папок пока нет")
            list.forEachIndexed { i, f ->
                if (i > 0) RowDivider()
                val types = FolderTypes.filter { it.first in strings(f.optJSONArray("types")) }.joinToString(", ") { it.second.lowercase() }
                val n = chats.count { inFolder(it, f, me) }
                Row(Modifier.fillMaxWidth().clickable { editing = f to false }.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(f.optString("emoji").ifBlank { "📁" }, fontSize = 22.sp)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(f.optString("title"), color = LocalCipher.current.text, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                        Text(types.ifBlank { "выбранные чаты" } + (if (f.optBoolean("unread")) " · только непрочитанные" else "") + " · $n чат.", color = LocalCipher.current.muted, fontSize = 12.sp)
                    }
                    if (i > 0) TextButton({ persist(list.toMutableList().also { l -> val t = l[i - 1]; l[i - 1] = l[i]; l[i] = t }) }) { Text("↑", color = LocalCipher.current.accent, fontSize = 18.sp) }
                }
            }
        }
        PrimaryButton("Создать папку") { editing = JSONObject().put("id", newId()).put("title", "").put("emoji", "📁").put("types", JSONArray()).put("chats", JSONArray()).put("exclude", JSONArray()) to true }
        val unused = FolderPresets.filter { p -> list.none { it.optString("title") == p.title } }
        if (unused.isNotEmpty()) {
            Caption("Рекомендуемые")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                unused.forEach { p ->
                    Chip(p.emoji + " " + p.title) {
                        val f = JSONObject().put("id", newId()).put("title", p.title).put("emoji", p.emoji).put("types", JSONArray(p.types)).put("chats", JSONArray()).put("exclude", JSONArray())
                        if (p.unread) f.put("unread", true)
                        if (p.types.isEmpty()) editing = f to true else { persist(list + f); toastText(context, "Папка «${p.title}» создана") }
                    }
                }
            }
        }
    }
}

@Composable
private fun FolderEditor(f: JSONObject, fresh: Boolean, onBack: () -> Unit, onSave: (JSONObject, Boolean) -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val chats by CipherionApp.repo.chats.collectAsState()
    var title by remember { mutableStateOf(f.optString("title")) }
    var emoji by remember { mutableStateOf(f.optString("emoji")) }
    val types = remember { mutableStateListOf<String>().apply { addAll(strings(f.optJSONArray("types"))) } }
    var unread by remember { mutableStateOf(f.optBoolean("unread")) }
    val modes = remember { mutableStateMapOf<String, String>().apply { strings(f.optJSONArray("chats")).forEach { put(it, "in") }; strings(f.optJSONArray("exclude")).forEach { put(it, "out") } } }
    var q by remember { mutableStateOf("") }
    var confirmDelete by remember { mutableStateOf(false) }
    SettingsPageFrame(if (fresh) "Новая папка" else "Папка", onBack) {
        Row {
            InputField("Значок", emoji, { if (it.length <= 4) emoji = it }, "📁", modifier = Modifier.width(84.dp))
            Spacer(Modifier.width(10.dp))
            InputField("Название", title, { if (it.length <= 24) title = it }, "Например, Работа", modifier = Modifier.weight(1f))
        }
        Caption("Включать автоматически")
        Group {
            FolderTypes.forEach { (k, l) -> ToggleRow(l, k in types) { if (it) types += k else types -= k } }
            ToggleRow("Только с непрочитанными", unread) { unread = it }
        }
        Caption("Чаты")
        InputField(null, q, { q = it }, "Поиск чата")
        Spacer(Modifier.height(8.dp))
        Group {
            chats.sortedBy { it.title.lowercase() }.filter { q.isBlank() || it.title.lowercase().contains(q.trim().lowercase()) }.forEach { chat ->
                val mode = modes[chat.id] ?: ""
                Row(Modifier.fillMaxWidth().clickable { modes[chat.id] = when (mode) { "" -> "in"; "in" -> "out"; else -> "" }.also { if (it.isEmpty()) modes.remove(chat.id) } }.padding(horizontal = 16.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(chat.title, color = c.text, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(when (mode) { "in" -> "В папке"; "out" -> "Исключить"; else -> "Авто" }, color = when (mode) { "in" -> c.accent; "out" -> c.danger; else -> c.muted }, fontSize = 13.sp)
                }
            }
        }
        Hint("Нажмите на чат: «Авто» → «В папке» → «Исключить».")
        PrimaryButton("Сохранить") {
            val chatsIn = modes.filterValues { it == "in" }.keys.toList()
            when {
                title.isBlank() -> toastText(context, "Введите название папки")
                types.isEmpty() && chatsIn.isEmpty() -> toastText(context, "Выберите типы чатов или добавьте чаты вручную")
                else -> {
                    val next = JSONObject().put("id", f.optString("id")).put("title", title.trim().take(24)).put("emoji", emoji.trim().take(4))
                        .put("types", JSONArray(types.toList())).put("unread", unread).put("chats", JSONArray(chatsIn)).put("exclude", JSONArray(modes.filterValues { it == "out" }.keys.toList()))
                    onSave(next, false)
                }
            }
        }
        if (!fresh) PrimaryButton("Удалить папку", danger = true) { confirmDelete = true }
    }
    if (confirmDelete) AlertDialog(onDismissRequest = { confirmDelete = false }, containerColor = MenuBg,
        title = { Text("Удалить папку «${f.optString("title")}»?", color = c.text) }, text = { Text("Чаты останутся.", color = c.muted) },
        confirmButton = { TextButton({ confirmDelete = false; onSave(f, true) }) { Text("Удалить", color = c.danger) } },
        dismissButton = { TextButton({ confirmDelete = false }) { Text("Отмена", color = c.muted) } })
}

// ---------- оформление ----------

private val AccentChoices = listOf("#83d9b5", "#8bbce9", "#c3a7ef", "#edb1ce", "#ea9fa5", "#f4ba9d", "#d7ae7a", "#ffe066", "#69fbd3", "#c0c9cd")

@Composable
private fun AppearancePage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val s by repo.settings.collectAsState()
    val current = themeName(s)
    val vip = repo.me?.vip == true
    var font by remember(s) { mutableStateOf(s.optInt("fontSize", 15).coerceIn(12, 20).toFloat()) }
    SettingsPageFrame("Оформление", onClose) {
        Spacer(Modifier.height(8.dp))
        Group {
            ToggleRow("Ночной режим", current != "White", "Ночной «Изумруд» или дневная White") { on ->
                scope.setting(context) { st ->
                    if (on) { val dark = st.optString("darkTheme"); st.put("theme", if (dark in WebThemes && dark != "White") dark else "Emerald") }
                    else { if (themeName(st) != "White") st.put("darkTheme", themeName(st)); st.put("theme", "White") }
                    st.put("systemTheme", false); st.remove("accent")
                }
            }
        }
        // Превью, как .theme-preview на сайте.
        Column(Modifier.padding(top = 14.dp).fillMaxWidth().clip(RoundedCornerShape(18.dp)).ambient(c).border(1.dp, c.hairline, RoundedCornerShape(18.dp)).padding(14.dp)) {
            Text("Всё начинается с «привет» ✨", color = c.text, fontSize = font.sp, modifier = Modifier.background(c.glass, RoundedCornerShape(16.dp)).padding(horizontal = 12.dp, vertical = 8.dp))
            Spacer(Modifier.height(8.dp))
            Text("Привет! 👋", color = c.outText, fontSize = font.sp, modifier = Modifier.align(Alignment.End).background(Brush.linearGradient(listOf(c.outTop, c.outBottom)), RoundedCornerShape(16.dp)).padding(horizontal = 12.dp, vertical = 8.dp))
        }
        ThemeGroups.forEach { (caption, names) ->
            Caption(caption)
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                names.forEach { name ->
                    val t = WebThemes.getValue(name)
                    val locked = name in VipThemes && !vip
                    ThemeCard(name, t, ThemeLabels[name] ?: name, selected = current == name, locked = locked) {
                        if (locked) toastText(context, "Тема доступна с Cipherion VIP")
                        else scope.setting(context) { it.put("theme", name); it.remove("accent"); it.put("systemTheme", false) }
                    }
                }
            }
        }
        Caption("Акцентный цвет")
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val chosen = s.optString("accent")
            Box(Modifier.size(38.dp).clip(CircleShape).border(2.dp, if (chosen.isBlank()) c.text else c.line, CircleShape).clickable { scope.setting(context) { it.remove("accent") } }, contentAlignment = Alignment.Center) { Text("А", color = c.text, fontSize = 13.sp) }
            AccentChoices.forEach { hex ->
                val col = Color(android.graphics.Color.parseColor(hex))
                Box(Modifier.size(38.dp).clip(CircleShape).background(col).border(2.dp, if (chosen.equals(hex, true)) c.text else Color.Transparent, CircleShape).clickable { scope.setting(context) { it.put("accent", hex) } }, contentAlignment = Alignment.Center) {
                    if (chosen.equals(hex, true)) Icon(Icons.Filled.Check, null, tint = Color(0xFF0B1716), modifier = Modifier.size(18.dp))
                }
            }
        }
        Caption("Размер текста сообщений: ${font.toInt()}")
        Group {
            Slider(font, { font = it }, valueRange = 12f..20f, steps = 7, onValueChangeFinished = { val v = font.toInt(); scope.setting(context) { it.put("fontSize", v) } },
                colors = SliderDefaults.colors(thumbColor = c.accent, activeTrackColor = c.accent, inactiveTrackColor = c.text.copy(alpha = .12f)), modifier = Modifier.padding(horizontal = 16.dp))
        }
        Spacer(Modifier.height(10.dp))
        Group {
            NavRow("Обои чатов", detail = "Системные, живые и своё фото") { onClose(); pendingSection = "wallpapers" }
        }
        PrimaryButton("Сбросить оформление", danger = true) {
            scope.setting(context) { st -> listOf("theme", "accent", "opacity", "blur", "radius", "wallpaper", "navPhoto", "glass", "chatPattern", "customBackground", "textColor", "fontSize").forEach(st::remove) }
        }
        Hint("Тема и цвета сохраняются в аккаунте и применяются на сайте и в приложении. Яркие темы на телефоне показаны без анимации.")
    }
}

/** Раздел, который нужно открыть следующим (переход «Оформление» → «Обои»). */
internal var pendingSection by mutableStateOf<String?>(null)

@Composable
private fun ThemeCard(name: String, t: WebTheme, label: String, selected: Boolean, locked: Boolean, onClick: () -> Unit) {
    val c = LocalCipher.current
    val tc = remember(name) { themeColors(JSONObject().put("theme", name)) }
    Column(Modifier.width(104.dp).clip(RoundedCornerShape(16.dp)).ambient(tc).border(2.dp, if (selected) c.accent else c.line, RoundedCornerShape(16.dp)).clickable(onClick = onClick).padding(10.dp)) {
        Box(Modifier.fillMaxWidth().height(14.dp).background(tc.glass, RoundedCornerShape(7.dp)))
        Spacer(Modifier.height(6.dp))
        Box(Modifier.width(56.dp).height(14.dp).align(Alignment.End).background(Brush.linearGradient(listOf(tc.outTop, tc.outBottom)), RoundedCornerShape(7.dp)))
        Spacer(Modifier.height(10.dp))
        Text((if (locked) "🔒 " else "") + label, color = tc.text, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

// ---------- обои (public/wallpapers.js) ----------

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WallpapersPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val s by repo.settings.collectAsState()
    val value = s.opt("wallpaper")?.takeIf { it != JSONObject.NULL }
    var dim by remember(s) { mutableStateOf(((value as? JSONObject)?.optDouble("dim", 0.0) ?: 0.0).toFloat()) }
    var uploading by remember { mutableStateOf(false) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.launch {
            uploading = true
            runCatching { val id = repo.uploadImage(uri); repo.updateSettings { it.put("wallpaper", JSONObject().put("kind", "photo").put("src", "/api/media/$id")) } }
                .onSuccess { toastText(context, "Обои установлены") }.onFailure { toastText(context, humanError(it)) }
            uploading = false
        }
    }
    fun apply(v: JSONObject?) = scope.setting(context) { if (v == null) it.remove("wallpaper") else it.put("wallpaper", v.also { o -> if (dim > 0) o.put("dim", dim.toDouble()) }) }
    fun isSel(kind: String, id: String) = (value as? JSONObject)?.let { it.optString("kind") == kind && it.optString("id") == id } == true
    SettingsPageFrame("Обои", onClose) {
        Hint("Обои показываются под всеми чатами. Для отдельного чата их можно выбрать в его профиле: «Обои чата».")
        Caption("Системные")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            WallTile("Без обоев", null, value == null) { apply(null) }
            SystemWallpapers.forEach { p -> WallTile(p.name, wallpaperColors(JSONObject().put("kind", "preset").put("id", p.id), c), isSel("preset", p.id), JSONObject().put("kind", "preset").put("id", p.id)) { apply(JSONObject().put("kind", "preset").put("id", p.id)) } }
        }
        Caption("Цветовые поля")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            LiveWallpapers.forEach { p -> WallTile(p.name, wallpaperColors(JSONObject().put("kind", "live").put("id", p.id), c), isSel("live", p.id)) { apply(JSONObject().put("kind", "live").put("id", p.id)) } }
        }
        Hint("На сайте эти обои медленно переливаются; в приложении они неподвижны, чтобы не нагружать телефон.")
        Caption("Обои от ИИ")
        var prompt by remember { mutableStateOf("") }
        var variants by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
        var generating by remember { mutableStateOf(false) }
        InputField(null, prompt, { prompt = it.take(200) }, "Например: ночной город под дождём")
        PrimaryButton(if (generating) "Создаём…" else "Создать варианты", enabled = prompt.isNotBlank() && !generating) {
            generating = true
            scope.launch {
                runCatching { repo.api.obj("/ai/wallpaper", "POST", JSONObject().put("prompt", prompt.trim())) }
                    .onSuccess { r -> variants = r.optJSONArray("variants")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } }.orEmpty() }
                    .onFailure { toastText(context, humanError(it)) }
                generating = false
            }
        }
        fun aiSpec(v: JSONObject) = JSONObject().put("kind", "ai").put("name", v.optString("name")).put("motif", v.optString("motif")).put("colors", v.optJSONArray("colors")).put("seed", v.optLong("seed"))
        fun applyAi(v: JSONObject) {
            val spec = aiSpec(v)
            scope.setting(context) { st ->
                val mine = st.optJSONArray("aiWallpapers") ?: JSONArray()
                val list = (0 until mine.length()).map { mine.getJSONObject(it) }.filter { it.toString() != spec.toString() }
                st.put("aiWallpapers", JSONArray((listOf(JSONObject(spec.toString())) + list).take(12)))
                st.put("wallpaper", JSONObject(spec.toString()).also { o -> if (dim > 0) o.put("dim", dim.toDouble()) })
            }
        }
        val mine = s.optJSONArray("aiWallpapers")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()
        if (variants.isNotEmpty() || mine.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            (variants + mine).distinctBy { it.optString("motif") + it.optJSONArray("colors") + it.optLong("seed") }.forEach { v ->
                val sel = (value as? JSONObject)?.let { it.optString("kind") == "ai" && it.optLong("seed") == v.optLong("seed") && it.optString("motif") == v.optString("motif") } == true
                WallTile(v.optString("name"), wallpaperColors(aiSpec(v), c), sel, aiSpec(v)) { applyAi(v) }
            }
        }
        PrimaryButton(if (uploading) "Загрузка…" else "Своё фото", enabled = !uploading) { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
        if (value != null) {
            Caption("Затемнение: ${(dim * 100).toInt()}%")
            Group {
                Slider(dim, { dim = it }, valueRange = 0f..0.7f, onValueChangeFinished = {
                    val d = dim
                    scope.setting(context) { st -> val v = st.opt("wallpaper"); val o = if (v is String) JSONObject().put("kind", "photo").put("src", v) else (v as? JSONObject); if (o != null) st.put("wallpaper", o.put("dim", d.toDouble())) }
                }, colors = SliderDefaults.colors(thumbColor = c.accent, activeTrackColor = c.accent, inactiveTrackColor = c.text.copy(alpha = .12f)), modifier = Modifier.padding(horizontal = 16.dp))
            }
        }
    }
}

@Composable
private fun WallTile(name: String, colors: List<Color>?, selected: Boolean, value: JSONObject? = null, onClick: () -> Unit) {
    val c = LocalCipher.current
    Column(Modifier.width(98.dp).clickable(onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(98.dp, 130.dp).clip(RoundedCornerShape(14.dp)).then(if (colors != null) Modifier.wallpaperFill(colors) else Modifier.background(c.text.copy(alpha = .06f)))
            .border(2.dp, if (selected) c.accent else c.line, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
            wallpaperSpec(value)?.let { WallpaperArt(it, Modifier.matchParentSize(), 240) }
            if (colors == null) Icon(Icons.Outlined.Image, null, tint = c.muted)
            if (selected) Box(Modifier.size(26.dp).clip(CircleShape).background(c.accent), contentAlignment = Alignment.Center) { Icon(Icons.Filled.Check, null, tint = c.onAccent, modifier = Modifier.size(16.dp)) }
        }
        Text(name, color = c.text, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
    }
}

// ---------- данные и память ----------

private fun dirSize(f: java.io.File): Long = if (f.isDirectory) f.listFiles()?.sumOf(::dirSize) ?: 0 else f.length()
private fun megabytes(n: Long) = "%.1f МБ".format(n / 1048576.0).replace('.', ',')

@Composable
private fun StoragePage(onClose: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var media by remember { mutableStateOf<Long?>(null) }
    var messages by remember { mutableStateOf<Long?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    LaunchedEffect(tick) {
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            media = dirSize(context.cacheDir)
            messages = java.io.File(context.filesDir, "cache").listFiles()?.filter { it.name.startsWith("m-") }?.sumOf { it.length() } ?: 0
        }
    }
    SettingsPageFrame("Данные и память", onClose) {
        Hint("Файлы хранятся на сервере. Медиа загружаются при открытии чата, аудио и видео не воспроизводятся автоматически.")
        Caption("На этом телефоне")
        Group {
            NavRow("Фото, видео и файлы", media?.let(::megabytes) ?: "…", detail = "Скачанные медиа и миниатюры") {}
            RowDivider()
            NavRow("Сообщения", messages?.let(::megabytes) ?: "…", detail = "Последние сообщения для быстрого открытия без сети") {}
        }
        PrimaryButton("Очистить кэш медиа") {
            scope.launch {
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    CipherionApp.images.diskCache?.clear(); CipherionApp.images.memoryCache?.clear()
                    context.cacheDir.listFiles()?.forEach { it.deleteRecursively() }
                }
                toastText(context, "Кэш очищен"); tick++
            }
        }
        PrimaryButton("Очистить сохранённые сообщения", danger = true) {
            scope.launch {
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { java.io.File(context.filesDir, "cache").listFiles()?.filter { it.name.startsWith("m-") }?.forEach { it.delete() } }
                toastText(context, "Сообщения загрузятся с сервера заново"); tick++
            }
        }
        Hint("Сообщения и файлы на сервере не удаляются — только их копии на телефоне.")
    }
}

// ---------- истории ----------

@Composable
private fun StoryArchivePage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    var list by remember { mutableStateOf<List<Story>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var open by remember { mutableStateOf<Int?>(null) }
    LaunchedEffect(tick) { runCatching { (repo.api.call("/stories?archive=1") as? JSONArray ?: JSONArray()).let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it)?.let(Story::parse) } } }.onSuccess { list = it; error = null }.onFailure { error = humanError(it) } }
    SettingsPageFrame("Архив историй", onClose) {
        val l = list
        if (l == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Spacer(Modifier.height(8.dp))
        Group {
            if (l.isEmpty()) Hint("Здесь появятся ваши истории спустя 24 часа.")
            l.forEachIndexed { i, s ->
                if (i > 0) RowDivider()
                NavRow(s.caption.take(50).ifBlank { if (s.kind == "text") "Текст" else if (s.kind == "video") "Видео" else "Фото" }, detail = dayLabel(s.created) + ", " + time(s.created)) { open = i }
            }
        }
    }
    open?.let { i -> Box(Modifier.fillMaxSize().background(c.bg)) { StoryViewer(list.orEmpty().drop(i)) { open = null } } }
}

@Composable
private fun StorySettingsPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var p by remember { mutableStateOf<JSONObject?>(null) }
    var contacts by remember { mutableStateOf<List<User>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    val friends = remember { mutableStateListOf<String>() }
    val subs = remember { mutableStateListOf<String>() }
    var reactions by remember { mutableStateOf(true) }
    var replies by remember { mutableStateOf(true) }
    LaunchedEffect(tick) {
        runCatching { repo.api.obj("/stories/preferences") to users(repo.api.call("/contacts") as? JSONArray) }.onSuccess { (pr, cs) ->
            p = pr; contacts = cs; error = null
            friends.clear(); friends.addAll(strings(pr.optJSONArray("friends"))); subs.clear(); subs.addAll(strings(pr.optJSONArray("subscriptions")))
            reactions = pr.optBoolean("reactions"); replies = pr.optBoolean("replies")
        }.onFailure { error = humanError(it) }
    }
    SettingsPageFrame("Настройки историй", onClose) {
        if (p == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Caption("Уведомления")
        Group {
            ToggleRow("О реакциях", reactions) { reactions = it }
            ToggleRow("Об ответах", replies) { replies = it }
        }
        Caption("Близкие друзья и новые истории")
        Group {
            if (contacts.isEmpty()) Hint("Сначала добавьте людей в контакты (Конфиденциальность → Мои контакты).")
            contacts.forEach { u ->
                Column(Modifier.fillMaxWidth()) {
                    PersonLine(u, null) {}
                    Row(Modifier.padding(start = 66.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Chip("Близкий друг", u.id in friends) { if (u.id in friends) friends -= u.id else friends += u.id }
                        Chip("Новые истории", u.id in subs) { if (u.id in subs) subs -= u.id else subs += u.id }
                    }
                }
            }
        }
        PrimaryButton("Сохранить") {
            scope.act(context, "Настройки сохранены") {
                repo.api.call("/stories/preferences", "PATCH", JSONObject().put("reactions", reactions).put("replies", replies).put("friends", JSONArray(friends.toList())).put("subscriptions", JSONArray(subs.toList())))
                onClose()
            }
        }
    }
}

// ---------- AI: разрешения и память (aiSettings в public/extensions.js) ----------

private val AiAccess = listOf("direct" to "Личные чаты", "group" to "Группы", "channel" to "Каналы", "photos" to "Фотографии", "files" to "Документы", "voice" to "Голосовые", "contacts" to "Контакты")
private val AiStyles = listOf("Кратко", "Дружелюбно", "Подробно", "Официально")

@Composable
fun AiSettingsPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val chats by repo.chats.collectAsState()
    var config by remember { mutableStateOf<JSONObject?>(null) }
    var s by remember { mutableStateOf(JSONObject()) }
    var memories by remember { mutableStateOf<JSONArray>(JSONArray()) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var editMemory by remember { mutableStateOf<JSONObject?>(null) }
    var confirm by remember { mutableStateOf<String?>(null) }
    var choose by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(tick) {
        runCatching { repo.api.obj("/ai/config") }.onSuccess { config = it; s = JSONObject((it.optJSONObject("settings") ?: JSONObject()).toString()); error = null }.onFailure { error = humanError(it) }
        memories = runCatching { repo.api.call("/ai/memory") as? JSONArray }.getOrNull() ?: JSONArray()
    }
    fun put(k: String, v: Any) { s = JSONObject(s.toString()).put(k, v) }
    SettingsPageFrame("AI · разрешения и память", onClose) {
        val cfg = config
        if (cfg == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Hint((if (cfg.optBoolean("configured")) "Модель подключена на сервере." else "Модель ещё не подключена администратором.") + " При запросе разрешённые данные передаются указанному администратором AI-провайдеру. Отправка сообщений всегда остаётся за вами.")
        Spacer(Modifier.height(10.dp))
        Group { ToggleRow("Включить AI", s.optBoolean("enabled")) { put("enabled", it) } }
        Caption("Ассистент")
        Group {
            RadioRow("Cypher AI", s.optString("assistant") != "cipherion", "Характер ассистента Cypher") { put("assistant", "cypher") }
            RadioRow("Cipherion AI", s.optString("assistant") == "cipherion", "Нейтральный") { put("assistant", "cipherion") }
        }
        InputField("Как Cypher обращается к вам", s.optString("address"), { if (it.length <= 80) put("address", it) }, "По имени или никак")
        InputField("Язык ответов", s.optString("language", "Русский"), { if (it.length <= 40) put("language", it) }, "Русский")
        Spacer(Modifier.height(10.dp))
        Group {
            val models = strings(cfg.optJSONArray("models"))
            NavRow("Модель", s.optString("model").ifBlank { models.firstOrNull() ?: "—" }) { if (models.isNotEmpty()) choose = "model" }
            RowDivider()
            NavRow("Стиль ответа", s.optString("style").ifBlank { "Дружелюбно" }) { choose = "style" }
        }
        Caption("Доступ к данным")
        Group { AiAccess.forEach { (k, t) -> ToggleRow(t, s.optBoolean(k)) { put(k, it) } } }
        Hint("Дополнительно выберите конкретные чаты. По умолчанию доступ закрыт.")
        Spacer(Modifier.height(8.dp))
        Group {
            val ids = strings(s.optJSONArray("chatIds"))
            chats.forEach { chat -> ToggleRow(chat.title, chat.id in ids) { on -> put("chatIds", JSONArray(if (on) ids + chat.id else ids - chat.id)) } }
        }
        Caption("Память")
        Group { ToggleRow("Помнить и использовать в ответах", s.optBoolean("memory")) { put("memory", it); put("personalization", it) } }
        PrimaryButton("Сохранить разрешения") {
            val next = JSONObject(s.toString())
            scope.act(context, "Разрешения AI сохранены") { repo.updateSettings { it.put("ai", next) } }
        }
        Caption("Что AI помнит")
        Hint("Память сохраняется только по вашей команде. Обычные чаты автоматически не анализируются.")
        Spacer(Modifier.height(8.dp))
        Group {
            if (memories.length() == 0) Hint("Пока ничего.")
            for (i in 0 until memories.length()) {
                val m = memories.getJSONObject(i)
                Row(Modifier.fillMaxWidth().clickable { editMemory = m }.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(m.optString("body"), color = c.text, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.weight(1f))
                    Icon(Icons.Outlined.Delete, "Удалить", tint = c.muted, modifier = Modifier.padding(start = 8.dp).size(20.dp).clickable {
                        scope.act(context) { repo.api.call("/ai/memory", "DELETE", JSONObject().put("id", m.optString("id"))); tick++ }
                    })
                }
            }
        }
        PrimaryButton("Запомни это") { editMemory = JSONObject() }
        PrimaryButton("Очистить историю AI", danger = true) { confirm = "history" }
        PrimaryButton("Удалить историю и память AI", danger = true) { confirm = "data" }
    }
    editMemory?.let { m ->
        var text by remember(m) { mutableStateOf(m.optString("body")) }
        AlertDialog(onDismissRequest = { editMemory = null }, containerColor = MenuBg,
            title = { Text(if (m.has("id")) "Изменить память" else "Что сохранить в памяти?", color = c.text) },
            text = { InputField(null, text, { if (it.length <= 2000) text = it }, "Например: я вегетарианец", singleLine = false) },
            confirmButton = { TextButton({
                val body = text.trim(); editMemory = null
                if (body.isNotEmpty()) scope.act(context) { repo.api.call("/ai/memory", "POST", JSONObject().put("body", body).apply { if (m.has("id")) put("id", m.optString("id")) }); tick++ }
            }) { Text("Сохранить", color = c.accent) } },
            dismissButton = { TextButton({ editMemory = null }) { Text("Отмена", color = c.muted) } })
    }
    confirm?.let { what ->
        AlertDialog(onDismissRequest = { confirm = null }, containerColor = MenuBg,
            title = { Text(if (what == "history") "Удалить историю AI?" else "Удалить всю историю и память AI?", color = c.text) },
            confirmButton = { TextButton({
                confirm = null
                scope.act(context, "Удалено") { repo.api.call(if (what == "history") "/ai/history" else "/ai/data", "DELETE", JSONObject()); tick++ }
            }) { Text("Удалить", color = c.danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text("Отмена", color = c.muted) } })
    }
    choose?.let { what ->
        val options = if (what == "model") strings(config?.optJSONArray("models")) else AiStyles
        AlertDialog(onDismissRequest = { choose = null }, containerColor = MenuBg,
            title = { Text(if (what == "model") "Модель" else "Стиль ответа", color = c.text) },
            text = { Column(Modifier.verticalScroll(rememberScrollState())) { options.forEach { o -> RadioRow(o, s.optString(what) == o) { put(what, o); choose = null } } } },
            confirmButton = {})
    }
}

// ---------- мои боты (public/bots.js) ----------

@Composable
private fun BotsPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<JSONArray?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var page by remember { mutableStateOf<JSONObject?>(null) }
    var token by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(tick) { runCatching { repo.api.call("/bots") as? JSONArray ?: JSONArray() }.onSuccess { list = it; error = null }.onFailure { error = humanError(it) } }
    var featured by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var miniApp by remember { mutableStateOf<io.cipherion.app.data.MiniAppLaunch?>(null) }
    LaunchedEffect(Unit) { runCatching { repo.featuredMiniApps() }.onSuccess { featured = it } }
    miniApp?.let { l -> MiniAppScreen(l) { miniApp = null } }
    val current = page
    if (current != null) {
        val fresh = !current.has("id")
        var name by remember(current) { mutableStateOf(current.optString("name")) }
        var username by remember(current) { mutableStateOf("") }
        var description by remember(current) { mutableStateOf(current.optString("description")) }
        var webhook by remember(current) { mutableStateOf(current.optString("webhook")) }
        SettingsPageFrame(if (fresh) "Новый бот" else current.optString("name"), { page = null }) {
            InputField("Имя", name, { if (it.length <= 64) name = it }, "Помощник")
            if (fresh) InputField("Username (в конце «bot»)", username, { if (it.length <= 32) username = it.filter { ch -> ch.isLetterOrDigit() || ch == '_' } }, "helper_bot")
            else Hint("@" + current.optString("username"))
            InputField("Описание", description, { if (it.length <= 500) description = it }, "", singleLine = false)
            if (!fresh) InputField("Вебхук (необязательно)", webhook, { webhook = it.trim() }, "https://example.com/cipherion")
            PrimaryButton(if (fresh) "Создать" else "Сохранить", enabled = name.isNotBlank() && (!fresh || Regex("^[a-zA-Z0-9_]{2,28}[bB][oO][tT]$").matches(username))) {
                scope.act(context) {
                    if (fresh) {
                        val r = repo.api.obj("/bots", "POST", JSONObject().put("name", name.trim()).put("username", username).put("description", description))
                        page = null; token = r.optString("token")
                    } else {
                        repo.api.call("/bots/" + current.optString("id"), "PATCH", JSONObject().put("name", name.trim()).put("description", description).put("webhook", webhook)
                            .put("menu_url", current.optJSONObject("menu")?.optString("url").orEmpty()).put("menu_text", current.optJSONObject("menu")?.optString("text").orEmpty()))
                        toastText(context, "Сохранено"); page = null
                    }
                    tick++
                }
            }
            if (!fresh) {
                PrimaryButton("Написать боту") { scope.act(context) { repo.openDirect(current.optString("id")); toastText(context, "Чат с ботом добавлен в список чатов") } }
                PrimaryButton("Выпустить новый токен") { confirm = "token" }
                PrimaryButton("Удалить бота", danger = true) { confirm = "delete" }
            }
        }
    } else SettingsPageFrame("Мои боты", onClose) {
        val l = list
        if (l == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Hint("Боты отвечают на сообщения автоматически: напишите программу, которая работает с API Cipherion по токену.")
        Spacer(Modifier.height(10.dp))
        Group {
            if (l.length() == 0) Hint("У вас пока нет ботов")
            for (i in 0 until l.length()) {
                val b = l.getJSONObject(i)
                Row(Modifier.fillMaxWidth().clickable { page = b }.padding(horizontal = 14.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(b.optString("name"), null, 40.dp)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(b.optString("name"), color = c.text, fontSize = 15.sp)
                        Text("@" + b.optString("username") + if (b.optString("webhook").isNotBlank()) " · вебхук" else "", color = c.muted, fontSize = 12.sp)
                    }
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = c.muted)
                }
            }
        }
        PrimaryButton("Создать бота") { page = JSONObject() }
        if (featured.isNotEmpty()) {
            Caption("Мини-приложения")
            Group {
                featured.forEachIndexed { i, f ->
                    if (i > 0) RowDivider()
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                        Avatar(f.optString("name"), null, 40.dp)
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(f.optString("name"), color = c.text, fontSize = 15.sp)
                            Text("@" + f.optString("username") + f.optString("description").takeIf { it.isNotBlank() }?.let { " · $it" }.orEmpty(), color = c.muted, fontSize = 12.sp, maxLines = 2)
                        }
                        Chip("Чат") { scope.act(context) { repo.openDirect(f.optString("id")); toastText(context, "Чат добавлен в список чатов") } }
                        Spacer(Modifier.width(6.dp))
                        Chip(f.optJSONObject("menu")?.optString("text")?.ifBlank { null } ?: "Открыть") { scope.act(context) { miniApp = repo.launchMiniApp(f.optString("id")) } }
                    }
                }
            }
        }
        Hint("Запросы: POST ${repo.api.origin}/api/bot/<токен>/<метод> — getMe, getUpdates, sendMessage, editMessageText, setWebhook и другие. Подробное описание API — в разделе «Мои боты» на сайте. Чаты с ботом не шифруются сквозным образом.")
    }
    token?.let { t ->
        AlertDialog(onDismissRequest = { token = null }, containerColor = MenuBg,
            title = { Text("Токен бота", color = c.text) },
            text = { Column {
                Text("Сохраните токен: он показывается один раз. Любой, у кого есть токен, может управлять ботом.", color = c.muted, fontSize = 13.sp)
                Text(t, color = c.text, fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp).clip(RoundedCornerShape(10.dp)).background(c.text.copy(alpha = .06f)).padding(10.dp))
            } },
            confirmButton = { TextButton({ copyText(context, t, "Токен бота") }) { Icon(Icons.Outlined.ContentCopy, null, tint = c.accent, modifier = Modifier.size(16.dp)); Text(" Скопировать", color = c.accent) } },
            dismissButton = { TextButton({ token = null }) { Text("Готово", color = c.muted) } })
    }
    confirm?.let { what ->
        val b = page ?: return@let
        AlertDialog(onDismissRequest = { confirm = null }, containerColor = MenuBg,
            title = { Text(if (what == "token") "Выпустить новый токен?" else "Удалить бота @${b.optString("username")}?", color = c.text) },
            text = { Text(if (what == "token") "Старый токен перестанет работать." else "Он покинет все чаты.", color = c.muted) },
            confirmButton = { TextButton({
                confirm = null
                scope.act(context) {
                    if (what == "token") token = repo.api.obj("/bots/" + b.optString("id") + "/token", "POST", JSONObject()).optString("token")
                    else { repo.api.call("/bots/" + b.optString("id"), "DELETE"); toastText(context, "Бот удалён") }
                    page = null; tick++
                }
            }) { Text(if (what == "token") "Выпустить" else "Удалить", color = c.danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text("Отмена", color = c.muted) } })
    }
}

// ---------- VIP ----------

private val VipRows = listOf(
    Triple("✨ AI-ассистент", "20 запросов в день", "100 запросов в день, выбор модели"),
    Triple("🧠 Память AI", "100 записей", "500 записей"),
    Triple("🎙 Голосовые и кружочки", "До 3 минут", "До 10 минут"),
    Triple("🗓 Отложенные сообщения", "—", "До 50 публикаций"),
    Triple("📌 Закреплённые чаты", "До 5", "До 20"),
    Triple("🎨 Темы оформления", "Базовые", "+ Emerald VIP, Diamond Glass, Golden Glass, Aurora VIP, Cosmic"),
    Triple("💎 VIP-значок", "—", "Рядом с именем в чатах и профиле"),
    Triple("📝 О себе", "До 300 символов", "До 500 символов"),
)

@Composable
private fun VipPage(onClose: () -> Unit) {
    val repo = CipherionApp.repo
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var v by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var code by remember { mutableStateOf("") }
    var sub by remember { mutableStateOf<String?>(null) }
    when (sub) { "studio" -> { ProfileStudioPage { sub = null }; return }; "admin" -> { AdminPage { sub = null }; return } }
    LaunchedEffect(tick) { runCatching { repo.api.obj("/vip") }.onSuccess { v = it; error = null }.onFailure { error = humanError(it) } }
    SettingsPageFrame("Cipherion VIP", onClose) {
        val vip = v
        if (vip == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        val active = vip.optBoolean("active")
        Column(Modifier.padding(top = 8.dp).fillMaxWidth().glass(RoundedCornerShape(20.dp), c).padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(64.dp).clip(CircleShape).background(Brush.radialGradient(listOf(c.accent.copy(alpha = .6f), c.accent.copy(alpha = .1f)))), contentAlignment = Alignment.Center) { Text("✦", color = c.text, fontSize = 28.sp) }
            Text(repo.me?.name ?: "", color = c.text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 10.dp))
            Text(vip.optString("status"), color = c.accent, fontSize = 14.sp)
            val renewal = vip.optLong("renewal", 0)
            Text(if (active) (if (renewal > 0) "Действует до " + dayLabel(renewal) else "Бессрочный доступ") else "Расширенные возможности Cipherion", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
        }
        Caption("Возможности: обычный → VIP")
        Group {
            VipRows.forEachIndexed { i, (t, free, plus) ->
                if (i > 0) RowDivider()
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 9.dp)) {
                    Text(t, color = c.text, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                    Text("$free → $plus", color = c.muted, fontSize = 12.sp, lineHeight = 16.sp)
                }
            }
        }
        Hint("Платёжный провайдер ещё не настроен. VIP можно получить по промокоду или от администратора.")
        Caption("Промокод")
        InputField(null, code, { if (it.length <= 64) code = it.trim() }, "Промокод")
        PrimaryButton("Применить", enabled = code.isNotEmpty()) {
            scope.act(context, "Промокод применён") { repo.api.call("/vip/redeem", "POST", JSONObject().put("code", code)); code = ""; tick++ }
        }
        Spacer(Modifier.height(8.dp))
        Group {
            NavRow(if (active) "Выбрать VIP-значок и оформление" else "Оформление профиля") { sub = "studio" }
            if (vip.optBoolean("admin")) { RowDivider(); NavRow("Управление VIP") { sub = "admin" } }
        }
    }
}

// ---------- аккаунты ----------

// ---------- о приложении ----------

@Composable
private fun AboutPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    SettingsPageFrame("Cipherion", onClose) {
        Column(Modifier.padding(top = 8.dp).fillMaxWidth().glass(RoundedCornerShape(20.dp), c).padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(buildString { append("Cipherion") }, color = c.text, fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
            Text("Версия ${BuildConfig.VERSION_NAME} · Android", color = c.muted, fontSize = 13.sp)
            Text("Личное пространство для настоящих разговоров.", color = c.text, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 12.dp))
        }
        val context = LocalContext.current
        val scope = rememberCoroutineScope()
        var checking by remember { mutableStateOf(false) }
        Group {
            NavRow(if (checking) "Проверяем…" else "Проверить обновления", detail = "Новые версии приходят прямо в приложение") {
                if (checking) return@NavRow
                checking = true
                scope.launch {
                    try { if (Updater.check(context, force = true) == null) toastText(context, "У вас последняя версия") }
                    catch (e: Exception) { toastText(context, "Не удалось проверить: " + (e.message ?: "нет сети")) }
                    finally { checking = false }
                }
            }
        }
        Hint("Этот выпуск поддерживает сообщения со сквозным шифрованием, медиа, голосовые и кружки, группы, каналы с комментариями, темы, опросы, стикеры, истории (просмотр и публикацию), звонки WebRTC и голосовые комнаты, ботов с кнопками и мини-приложениями, AI-ассистента, несколько аккаунтов, перенос истории между устройствами, семейную панель, администрирование, студию профиля, свои наборы стикеров, код-пароль и все разделы настроек сайта. Надёжные звонки через разные сети требуют TURN на сервере.")
    }
}
