package io.cipherion.app.ui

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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.AutoStories
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.EmojiEmotions
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.CardGiftcard
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.Celebration
import androidx.compose.material.icons.outlined.People
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.SmartToy
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.Storage
import androidx.compose.material.icons.outlined.Wallpaper
import androidx.compose.material.icons.outlined.Devices
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PhoneAndroid
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import io.cipherion.app.BuildConfig
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Repository
import kotlinx.coroutines.launch

/**
 * Вкладка «Настройки»: профиль (имя, о себе, фото — как окно «Ваш профиль» на сайте),
 * ночной режим (та же настройка темы аккаунта), устройства и уведомления.
 */
@Composable
fun SettingsTab() {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val auth by repo.auth.collectAsState()
    val settings by repo.settings.collectAsState()
    val me = (auth as? Repository.Auth.SignedIn)?.me
    var editing by remember { mutableStateOf(false) }
    var devices by remember { mutableStateOf(false) }
    var section by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(pendingSection) { pendingSection?.let { section = it; pendingSection = null } }
    var uploading by remember { mutableStateOf(false) }
    var confirmLogout by remember { mutableStateOf(false) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.launch {
            uploading = true
            runCatching { repo.setAvatar(uri) }.onSuccess { toastText(context, "Фото обновлено") }.onFailure { toastText(context, humanError(it)) }
            uploading = false
        }
    }
    val dark = !isLightTheme(settings)

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 110.dp)) {
            TabHeader("Настройки", "Профиль, приватность и оформление")
            Column(Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 20.dp).glass(RoundedCornerShape(20.dp), c).padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Box {
                    Box(Modifier.clip(CircleShape).clickable(enabled = !uploading) { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) { Avatar(me?.name ?: "?", me?.avatar, 84.dp) }
                    Box(Modifier.align(Alignment.BottomEnd).size(28.dp).clip(CircleShape).background(c.accent).border(2.dp, c.bg, CircleShape), contentAlignment = Alignment.Center) {
                        if (uploading) CircularProgressIndicator(color = c.onAccent, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                        else Icon(Icons.Outlined.PhotoCamera, "Изменить фото", tint = c.onAccent, modifier = Modifier.size(16.dp))
                    }
                }
                Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(me?.name ?: "", color = c.text, fontSize = 20.sp, fontWeight = FontWeight(650), maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    NameBadges(me?.verified == true, me?.vipBadge, 17.sp)
                }
                Text("@" + (me?.username ?: ""), color = c.muted, fontSize = 13.sp)
                me?.bio?.let { Text(it, color = c.text.copy(alpha = .85f), fontSize = 14.sp, textAlign = TextAlign.Center, lineHeight = 19.sp, modifier = Modifier.padding(top = 10.dp)) }
                GlassAction(Icons.Outlined.Edit, "Изменить профиль") { editing = true }
            }

            SettingsSections.forEach { group ->
                val rows = group.filter { it.key != "admin-access" || me?.isAdmin == true }
                if (rows.isNotEmpty()) Column(Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 16.dp).glass(RoundedCornerShape(20.dp), c).padding(vertical = 6.dp)) {
                    rows.forEachIndexed { i, r ->
                        if (i > 0) Divider()
                        if (r.key == "night") SettingRow(r.icon, r.title, r.detail, r.color, trailing = {
                            Switch(dark, { on -> scope.launch { runCatching { repo.updateSettings { st ->
                                if (on) { val d = st.optString("darkTheme"); st.put("theme", if (d in WebThemes && d != "White") d else "Emerald") } else { if (themeName(st) != "White") st.put("darkTheme", themeName(st)); st.put("theme", "White") }
                                st.remove("accent") } }.onFailure { toastText(context, humanError(it)) } } },
                                colors = SwitchDefaults.colors(checkedThumbColor = c.onAccent, checkedTrackColor = c.accent, uncheckedTrackColor = c.text.copy(alpha = .1f), uncheckedBorderColor = c.line))
                        })
                        else SettingRow(r.icon, r.title, r.detail, r.color) { if (r.key == "devices") devices = true else section = r.key }
                    }
                }
            }
            Box(Modifier.padding(horizontal = 24.dp)) { GlassAction(Icons.AutoMirrored.Outlined.Logout, "Выйти", c.danger) { confirmLogout = true } }
            Text("Cipherion для Android ${BuildConfig.VERSION_NAME}", color = c.muted, fontSize = 11.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 14.dp))
        }
        if (devices) Box(Modifier.zIndex(5f)) { DevicesScreen { devices = false } }
        section?.let { key -> Box(Modifier.zIndex(5f)) { SettingsSection(key) { section = null } } }
    }

    if (editing && me != null) ProfileDialog(me.name, me.bio.orEmpty(), if (me.vip) 500 else 300, onDismiss = { editing = false }) { name, bio ->
        scope.launch {
            runCatching { repo.updateProfile(name, bio) }.onSuccess { editing = false; toastText(context, "Профиль сохранён") }.onFailure { toastText(context, humanError(it)) }
        }
    }
    if (confirmLogout) AlertDialog(onDismissRequest = { confirmLogout = false }, containerColor = MenuBg,
        title = { Text("Выйти из аккаунта?", color = c.text) },
        text = { Text("Чтобы снова открыть чаты на этом телефоне, нужно будет войти.", color = c.muted) },
        confirmButton = { TextButton({ confirmLogout = false; scope.launch { repo.signOut() } }) { Text("Выйти", color = c.danger) } },
        dismissButton = { TextButton({ confirmLogout = false }) { Text("Отмена", color = c.muted) } })
}

@Composable
private fun Divider() {
    val c = LocalCipher.current
    Box(Modifier.padding(start = 56.dp).fillMaxWidth().height(1.dp).background(c.line))
}

@Composable
private fun SettingRow(icon: ImageVector, title: String, subtitle: String?, color: Color? = null, trailing: (@Composable () -> Unit)? = null, onClick: (() -> Unit)? = null) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(32.dp).clip(RoundedCornerShape(10.dp)).background(color ?: c.accent.copy(alpha = .14f)), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = if (color != null) Color.White else c.accent, modifier = Modifier.size(18.dp))
        }
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(title, color = c.text, fontSize = 15.sp)
            subtitle?.let { Text(it, color = c.muted, fontSize = 12.sp) }
        }
        when {
            trailing != null -> trailing()
            onClick != null -> Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = c.muted)
        }
    }
}

@Composable
private fun Field(label: String, value: String, onChange: (String) -> Unit, singleLine: Boolean, counter: String? = null) {
    val c = LocalCipher.current
    Column(Modifier.fillMaxWidth().padding(top = 10.dp)) {
        Row { Text(label, color = c.muted, fontSize = 12.sp, modifier = Modifier.weight(1f)); counter?.let { Text(it, color = c.muted, fontSize = 11.sp) } }
        Box(Modifier.padding(top = 4.dp).fillMaxWidth().heightIn(min = 44.dp).clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .06f)).border(1.dp, c.line, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp, vertical = 12.dp)) {
            BasicTextField(value, onChange, singleLine = singleLine, maxLines = if (singleLine) 1 else 5, textStyle = TextStyle(color = c.text, fontSize = 15.sp), cursorBrush = SolidColor(c.accent), modifier = Modifier.fillMaxWidth())
        }
    }
}

/** «Ваш профиль» с сайта: имя до 80 символов, «О себе» до 300 (VIP — 500). */
@Composable
private fun ProfileDialog(name0: String, bio0: String, bioMax: Int, onDismiss: () -> Unit, onSave: (String, String) -> Unit) {
    val c = LocalCipher.current
    var name by remember { mutableStateOf(name0) }
    var bio by remember { mutableStateOf(bio0) }
    AlertDialog(onDismissRequest = onDismiss, containerColor = MenuBg,
        title = { Text("Ваш профиль", color = c.text) },
        text = {
            Column {
                Field("Имя", name, { if (it.length <= 80) name = it }, singleLine = true)
                Field("О себе", bio, { if (it.length <= bioMax) bio = it }, singleLine = false, counter = "${bio.length}/$bioMax")
            }
        },
        confirmButton = { TextButton({ onSave(name, bio) }, enabled = name.isNotBlank()) { Text("Сохранить", color = c.accent, fontWeight = FontWeight.SemiBold) } },
        dismissButton = { TextButton(onDismiss) { Text("Отмена", color = c.muted) } })
}

/** «Устройства» (public/devices.js): активные сеансы, завершить один или все другие. */
@Composable
internal fun DevicesScreen(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<Repository.Session>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf<String?>(null) }
    var approve by remember { mutableStateOf(false) }
    var history by remember { mutableStateOf(false) }
    suspend fun load() { runCatching { repo.sessions() }.onSuccess { list = it; error = null }.onFailure { error = humanError(it) } }
    LaunchedEffect(Unit) { load() }
    if (approve) ApproveDeviceDialog { approve = false; scope.launch { load() } }
    if (history) { HistoryTransferPage { history = false }; return }
    BackHandler(onBack = onClose)
    Column(Modifier.fillMaxSize().ambient(c).statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(42.dp).glass(CircleShape, c).clickable(onClick = onClose), contentAlignment = Alignment.Center) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = c.text) }
            Text("Устройства", color = c.text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 14.dp))
        }
        val items = list
        when {
            items == null && error == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp) }
            items == null -> Text(error ?: "", color = c.danger, modifier = Modifier.padding(24.dp))
            else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(items, key = { it.id }) { s ->
                    Row(Modifier.fillMaxWidth().glass(RoundedCornerShape(18.dp), c, shadow = false).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(38.dp).clip(CircleShape).background(c.accent.copy(alpha = .14f)), contentAlignment = Alignment.Center) {
                            Icon(if (s.agent.contains("Android", true) || s.agent.contains("iPhone", true)) Icons.Outlined.PhoneAndroid else Icons.Outlined.Devices, null, tint = c.accent, modifier = Modifier.size(20.dp))
                        }
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(agentName(s.agent), color = c.text, fontSize = 15.sp, maxLines = 1)
                            Text(if (s.current) "Это устройство" else "Активность: " + listTime(s.active), color = if (s.current) c.accent else c.muted, fontSize = 12.sp)
                        }
                        if (!s.current) TextButton({ confirm = s.id }) { Text("Завершить", color = c.danger, fontSize = 13.sp) }
                    }
                }
                item {
                    Spacer(Modifier.height(6.dp))
                    GlassAction(Icons.Outlined.History, "Перенос истории") { history = true }
                    Spacer(Modifier.height(10.dp))
                    GlassAction(Icons.Outlined.Devices, "Подключить устройство") { approve = true }
                    Text("На новом устройстве нажмите «Войти по QR-коду» и введите код с его экрана.", color = c.muted, fontSize = 12.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 6.dp))
                }
                if (items.count { !it.current } > 1) item {
                    Spacer(Modifier.height(6.dp))
                    GlassAction(Icons.AutoMirrored.Outlined.Logout, "Завершить все другие сеансы", c.danger) { confirm = "all" }
                }
            }
        }
    }
    confirm?.let { id ->
        AlertDialog(onDismissRequest = { confirm = null }, containerColor = MenuBg,
            title = { Text(if (id == "all") "Завершить все другие сеансы?" else "Завершить сеанс?", color = c.text) },
            text = { Text("На этих устройствах потребуется войти снова.", color = c.muted) },
            confirmButton = { TextButton({ confirm = null; scope.launch { runCatching { repo.endSession(id) }.onFailure { toastText(context, humanError(it)) }; load() } }) { Text("Завершить", color = c.danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text("Отмена", color = c.muted) } })
    }
}

private class SectionRow(val icon: ImageVector, val color: Color, val title: String, val detail: String, val key: String)

/** Те же группы и цвета, что `sections` в public/settings.js. */
private val SettingsSections = listOf(
    listOf(SectionRow(Icons.Outlined.People, Color(0xFF2F7DE1), "Аккаунты", "Переключение и добавление", "accounts"), SectionRow(Icons.Outlined.SmartToy, Color(0xFF1A95A3), "Мои боты", "Создание ботов и токены", "bots"),
        SectionRow(Icons.Outlined.Star, Color(0xFF8A56D8), "Cipherion VIP", "Подписка, подарки и возможности", "vip"), SectionRow(Icons.Outlined.Shield, Color(0xFF6F7B85), "Администрирование", "Управление Cipherion", "admin-access")),
    listOf(SectionRow(Icons.Outlined.Notifications, Color(0xFFE0444B), "Уведомления", "Звуки и ваш ритм общения", "notifications"), SectionRow(Icons.Outlined.Lock, Color(0xFF6F7B85), "Конфиденциальность", "Правила, пароль, 2FA, код-пароль", "privacy"),
        SectionRow(Icons.Outlined.ChatBubbleOutline, Color(0xFF2B9A5A), "Чаты", "Ввод текста и анимации", "chats"), SectionRow(Icons.Outlined.Folder, Color(0xFF2F7DE1), "Папки чатов", "Личные, работа, каналы — вкладки над списком", "folders"),
        SectionRow(Icons.Outlined.EmojiEmotions, Color(0xFFD6457E), "Стикеры и эмодзи", "Свои наборы и каталог", "stickers"),
        SectionRow(Icons.Outlined.DarkMode, Color(0xFF5662D8), "Ночной режим", "Ночной «Изумруд» или дневная White", "night"),
        SectionRow(Icons.Outlined.Palette, Color(0xFF5662D8), "Оформление", "Темы, акцент, размер текста", "appearance"),
        SectionRow(Icons.Outlined.Celebration, Color(0xFFD9730D), "Сезонные события", "Новый год, Хэллоуин, итоги года", "seasons"),
        SectionRow(Icons.Outlined.AutoAwesome, Color(0xFF8A56D8), "Студия профиля", "Фон, узор, рамка, значок", "studio"), SectionRow(Icons.Outlined.Wallpaper, Color(0xFF1A95A3), "Обои", "Системные и своё фото", "wallpapers"),
        SectionRow(Icons.Outlined.Devices, Color(0xFFD9730D), "Устройства", "Где выполнен вход в аккаунт", "devices"), SectionRow(Icons.Outlined.Storage, Color(0xFF1A95A3), "Данные и память", "Кэш и локальные данные", "storage"),
        SectionRow(Icons.Outlined.Language, Color(0xFF8A56D8), "Язык", "Русский", "language")),
    listOf(SectionRow(Icons.Outlined.History, Color(0xFFD9730D), "Архив историй", "Ваши истории спустя 24 часа", "story-archive"), SectionRow(Icons.Outlined.AutoStories, Color(0xFFD6457E), "Настройки историй", "Близкие друзья и уведомления", "story-settings")),
    listOf(SectionRow(Icons.Outlined.AutoAwesome, Color(0xFF5662D8), "AI", "Модель, разрешения и память", "ai"), SectionRow(Icons.Outlined.FavoriteBorder, Color(0xFFE0444B), "Семья и дети", "Правила и защита ребёнка", "family"),
        SectionRow(Icons.Outlined.CardGiftcard, Color(0xFFD6457E), "Пригласить друзей", "Ссылка, награды и достижения", "growth")),
    listOf(SectionRow(Icons.Outlined.Info, Color(0xFF2F7DE1), "О Cipherion", "Версия и возможности", "about")),
)

/** Короткое имя устройства из User-Agent. */
private fun agentName(agent: String): String = when {
    agent.startsWith("Cipherion Android") -> "Cipherion для Android"
    agent.contains("Cipherion", true) && agent.contains("Windows", true) -> "Cipherion для Windows"
    else -> {
        val browser = listOf("Edg" to "Edge", "OPR" to "Opera", "YaBrowser" to "Яндекс Браузер", "Firefox" to "Firefox", "Chrome" to "Chrome", "Safari" to "Safari").firstOrNull { agent.contains(it.first) }?.second
        val os = listOf("Android" to "Android", "iPhone" to "iPhone", "iPad" to "iPad", "Windows" to "Windows", "Mac OS" to "macOS", "Linux" to "Linux").firstOrNull { agent.contains(it.first) }?.second
        listOfNotNull(browser, os).joinToString(" · ").ifEmpty { agent.take(40).ifEmpty { "Неизвестное устройство" } }
    }
}
