// Cipherion для компьютера: окно, трей, уведомления. Экраны — общие с Android-версией (io.cipherion.app.ui),
// на широком окне список чатов и открытый чат стоят рядом, как в Telegram Desktop и на сайте.
package io.cipherion.desktop

import io.cipherion.app.ui.liquidPress
import androidx.activity.compose.BackDispatcher
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.Icons
import androidx.compose.material3.Icon
import androidx.compose.ui.graphics.Brush
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.ui.draw.rotate
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.Configuration
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Notification
import androidx.compose.ui.window.Tray
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.WindowPosition
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberTrayState
import androidx.compose.ui.window.rememberWindowState
import io.cipherion.app.BuildConfig
import io.cipherion.app.CipherionApp
import io.cipherion.app.DesktopHooks
import io.cipherion.app.data.Calls
import io.cipherion.app.data.KeepAliveService
import io.cipherion.app.data.Repository
import io.cipherion.app.ui.AuthScreen
import io.cipherion.app.ui.ChatListScreen
import io.cipherion.app.ui.ChatScreen
import io.cipherion.app.ui.CipherionTheme
import io.cipherion.app.ui.EffectOverlay
import io.cipherion.app.ui.LocalCipher
import io.cipherion.app.ui.LocalMessageFont
import io.cipherion.app.ui.Passcode
import io.cipherion.app.ui.PasscodeLock
import io.cipherion.app.ui.SeasonBackdrop
import io.cipherion.app.ui.SeasonOverlay
import io.cipherion.app.ui.UpdatePrompt
import io.cipherion.app.ui.Updater
import io.cipherion.app.ui.themeColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.awt.Frame
import java.awt.Taskbar
import java.awt.image.BufferedImage
import java.io.File

/** Чат, который открыть: из уведомления или по ссылке. */
private var openRequest by mutableStateOf<String?>(null)

fun main(args: Array<String>) {
    args.firstOrNull { it.startsWith("--selftest=") }?.let { kotlin.system.exitProcess(if (SelfTest.run(java.io.File(it.substringAfter('=')))) 0 else 1) }
    val dataDir = dataDirectory()
    // Второй запуск только показывает уже открытое окно.
    if (!SingleInstance.acquire(dataDir) { openRequest = openRequest ?: "" ; WindowControl.show() }) return
    CipherionApp.init(dataDir)
    val repo = CipherionApp.repo
    repo.start()
    Passcode.onLaunch(CipherionApp.instance)
    val startHidden = args.contains("--hidden")

    application {
        val windowState = rememberWindowState(size = DpSize(1200.dp, 780.dp), position = WindowPosition(Alignment.Center))
        var visible by remember { mutableStateOf(!startHidden) }
        val tray = rememberTrayState()
        val icon = remember { BitmapPainter(appIcon().toComposeImageBitmap()) }
        val chats by repo.chats.collectAsState()
        val unread = chats.filter { !it.muted }.sumOf { it.unread }
        var lastNotified by remember { mutableStateOf<String?>(null) }

        WindowControl.show = { visible = true; windowState.isMinimized = false; WindowControl.frame?.let { it.toFront(); it.requestFocus() } }
        DesktopHooks.minimize = { windowState.isMinimized = true }
        DesktopHooks.quit = { SingleInstance.release(); exitApplication(); kotlin.system.exitProcess(0) }

        // Новые сообщения и звонки, пока окно не на переднем плане: уведомление Windows и мигание кнопки на панели задач.
        LaunchedEffect(Unit) {
            repo.onIncoming = { chat, m ->
                val title = chat?.title ?: m.author?.name ?: "Cipherion"
                val text = if (chat != null && chat.kind != "direct" && m.author != null) m.author!!.name + ": " + m.preview else m.preview
                lastNotified = m.chatId
                tray.sendNotification(Notification(title, text.take(200), Notification.Type.None))
                WindowControl.attention()
            }
            Calls.onEnded = { text -> io.cipherion.app.ui.toastText(CipherionApp.instance, text) }
            Calls.onIncoming = { c ->
                val title = repo.chats.value.firstOrNull { it.id == c.optString("chat") }?.title ?: c.optString("name").ifBlank { "Cipherion" }
                tray.sendNotification(Notification(if (c.optBoolean("video")) "Входящий видеозвонок" else "Входящий звонок", "$title", Notification.Type.Info))
                WindowControl.show()
            }
        }
        LaunchedEffect(unread) { WindowControl.badge(unread); }

        Tray(icon = icon, tooltip = if (unread > 0) "Cipherion — непрочитанных: $unread" else "Cipherion", state = tray,
            onAction = { WindowControl.show(); lastNotified?.let { openRequest = it } },
            menu = {
                Item("Открыть Cipherion", onClick = { WindowControl.show() })
                Item("Проверить обновления", onClick = { WindowControl.show(); repo.scope.launch { runCatching { Updater.check(CipherionApp.instance, force = true) } } })
                Separator()
                Item("Выход", onClick = { DesktopHooks.quit() })
            })

        Window(
            onCloseRequest = { if (KeepAliveService.enabled(CipherionApp.instance)) { visible = false; Passcode.onBackground() } else DesktopHooks.quit() },
            state = windowState, visible = visible, title = "Cipherion", icon = icon,
            onPreviewKeyEvent = { e -> if (e.type == KeyEventType.KeyDown && e.key == Key.Escape) BackDispatcher.back() else false },
        ) {
            val frame = window
            LaunchedEffect(frame) {
                WindowControl.frame = frame
                androidx.activity.result.contract.FileDialogs.owner = frame
                frame.minimumSize = java.awt.Dimension(760, 540)
            }
            DisposableEffect(frame) {
                val l = object : java.awt.event.WindowAdapter() {
                    override fun windowGainedFocus(e: java.awt.event.WindowEvent?) {
                        repo.foreground = true; Passcode.onForeground(CipherionApp.instance); repo.events.start(); repo.events.reconnectNow()
                        repo.visibleChat?.let { repo.scope.launch { runCatching { repo.markRead(it) } } }
                    }
                    override fun windowLostFocus(e: java.awt.event.WindowEvent?) { repo.foreground = false }
                    override fun windowIconified(e: java.awt.event.WindowEvent?) { repo.foreground = false; Passcode.onBackground() }
                }
                frame.addWindowFocusListener(l); frame.addWindowListener(l)
                onDispose { frame.removeWindowFocusListener(l); frame.removeWindowListener(l) }
            }
            App()
        }
    }
}

@Composable
private fun App() {
    val repo = CipherionApp.repo
    val settings by repo.settings.collectAsState()
    val colors = remember(settings) { themeColors(settings) }
    CompositionLocalProvider(LocalContext provides CipherionApp.instance) {
        CipherionTheme(colors) {
            CompositionLocalProvider(LocalMessageFont provides settings.optInt("fontSize", 15).coerceIn(12, 20)) {
                val c = LocalCipher.current
                val auth by repo.auth.collectAsState()
                var current by remember { mutableStateOf<String?>(null) }
                LaunchedEffect(openRequest) { openRequest?.let { if (it.isNotEmpty()) current = it; openRequest = null } }
                BoxWithConstraints(Modifier.fillMaxSize().background(c.bg)) {
                    val w = maxWidth; val h = maxHeight
                    CompositionLocalProvider(LocalConfiguration provides Configuration(w.value.toInt(), h.value.toInt())) {
                        if (auth is Repository.Auth.SignedIn) SeasonBackdrop()
                        when (auth) {
                            Repository.Auth.Unknown -> Unit
                            Repository.Auth.SignedOut -> AuthScreen()
                            is Repository.Auth.SignedIn -> Panes(w.value, h.value, current, onOpen = { current = it }, onClose = { current = null })
                        }
                        if (auth is Repository.Auth.SignedIn) SeasonOverlay()
                        if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.CallOverlay()
                        if (auth is Repository.Auth.SignedIn) UpdatePrompt()
                        EffectOverlay()
                        if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.pendingTransfer?.let { io.cipherion.app.ui.TransferLinkDialog(it) { io.cipherion.app.ui.pendingTransfer = null } }
                        if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.pendingInvite?.let { (id, key) -> io.cipherion.app.ui.JoinCommunityDialog(id, key) { chat -> io.cipherion.app.ui.pendingInvite = null; chat?.let { current = it } } }
                        if (auth is Repository.Auth.SignedIn && Passcode.locked) PasscodeLock()
                        ToastHost(Modifier.align(Alignment.BottomCenter))
                    }
                }
            }
        }
    }
}

/** Широкое окно — список чатов слева и чат справа; узкое — как на телефоне, по одному экрану. */
@Composable
private fun Panes(width: Float, height: Float, current: String?, onOpen: (String) -> Unit, onClose: () -> Unit) {
    val c = LocalCipher.current
    if (width < 820f) {
        if (current == null) ChatListScreen(onOpen = onOpen, sharedText = null, onShareDone = {})
        else key(current) { ChatScreen(current, null, emptyList(), onBack = onClose) }
        return
    }
    val left = (width * .3f).coerceIn(330f, 420f)
    Row(Modifier.fillMaxSize()) {
        Box(Modifier.width((left + 80f).dp).fillMaxHeight()) {
            CompositionLocalProvider(LocalConfiguration provides Configuration(left.toInt(), height.toInt())) {
                ChatListScreen(onOpen = onOpen, sharedText = null, onShareDone = {}, rail = true)
            }
        }
        Box(Modifier.width(1.dp).fillMaxHeight().background(c.text.copy(alpha = .08f)))
        Box(Modifier.weight(1f).fillMaxHeight()) {
            CompositionLocalProvider(LocalConfiguration provides Configuration((width - left).toInt(), height.toInt())) {
                if (current == null) EmptyChat()
                else key(current) { ChatScreen(current, null, emptyList(), onBack = onClose) }
            }
        }
    }
}

/** Пустая правая часть, как .empty на сайте. */
@Composable
private fun EmptyChat() {
    val c = LocalCipher.current
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.widthIn(max = 420.dp).padding(24.dp)) {
            Box(Modifier.size(88.dp).rotate(-6f).clip(RoundedCornerShape(26.dp)).background(c.text.copy(alpha = .06f)).border(1.dp, c.text.copy(alpha = .1f), RoundedCornerShape(26.dp)), contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Outlined.Chat, null, tint = c.accent, modifier = Modifier.size(36.dp).rotate(6f))
            }
            Text("БЫТЬ НА СВЯЗИ — ПРОСТО", color = c.accent, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp, modifier = Modifier.padding(top = 30.dp))
            Text("Хорошие разговоры\nначинаются с «привет»", color = c.text, fontSize = 24.sp, lineHeight = 32.sp, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 12.dp))
            Text("Выберите чат или найдите человека по username, чтобы написать первым.", color = c.muted, fontSize = 13.sp, lineHeight = 18.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp))
            Row(Modifier.padding(top = 26.dp).liquidPress(RoundedCornerShape(14.dp), solid = true).clip(RoundedCornerShape(14.dp)).background(Brush.horizontalGradient(listOf(c.accent, c.accent.copy(alpha = .8f))))
                .clickable { io.cipherion.app.ui.requestTab = 0; io.cipherion.app.ui.requestNewChat = true }.padding(horizontal = 22.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Add, null, tint = c.onAccent, modifier = Modifier.size(20.dp))
                Text("Новый разговор", color = c.onAccent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 8.dp))
            }
            Row(Modifier.padding(top = 14.dp).liquidPress(RoundedCornerShape(14.dp)).clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .04f)).border(1.dp, c.text.copy(alpha = .1f), RoundedCornerShape(14.dp))
                .clickable { io.cipherion.app.ui.pendingSection = "growth"; io.cipherion.app.ui.requestTab = 3 }.padding(horizontal = 18.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Group, null, tint = c.text, modifier = Modifier.size(19.dp))
                Text("Позвать друзей в Cipherion", color = c.text, fontSize = 15.sp, modifier = Modifier.padding(start = 8.dp))
            }
            Row(Modifier.padding(top = 60.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Shield, null, tint = c.muted, modifier = Modifier.size(13.dp))
                Text("Ваше пространство. Ваш круг общения.", color = c.muted, fontSize = 11.sp, modifier = Modifier.padding(start = 6.dp))
            }
        }
    }
}

/** Короткие сообщения android.widget.Toast — плашкой внизу окна. */
@Composable
private fun ToastHost(modifier: Modifier) {
    var text by remember { mutableStateOf<String?>(null) }
    var seq by remember { mutableStateOf(0) }
    LaunchedEffect(Unit) { android.widget.Toast.sink = { t -> java.awt.EventQueue.invokeLater { text = t; seq++ } } }
    LaunchedEffect(seq) { if (text != null) { delay(2600); text = null } }
    AnimatedVisibility(text != null, modifier.padding(bottom = 90.dp), enter = fadeIn(), exit = fadeOut()) {
        Box(Modifier.clip(RoundedCornerShape(14.dp)).background(Color(0xE6202A36)).padding(horizontal = 16.dp, vertical = 10.dp)) {
            Text(text ?: "", color = Color.White, fontSize = 14.sp)
        }
    }
}

/** Окно приложения для действий вне Compose: показать, мигнуть на панели задач, счётчик на значке. */
object WindowControl {
    @Volatile var frame: Frame? = null
    @Volatile var show: () -> Unit = {}
    fun attention() {
        val f = frame ?: return
        if (f.isFocused) return
        runCatching { if (Taskbar.isTaskbarSupported() && Taskbar.getTaskbar().isSupported(Taskbar.Feature.USER_ATTENTION_WINDOW)) Taskbar.getTaskbar().requestWindowUserAttention(f) }
    }
    fun badge(n: Int) {
        val f = frame ?: return
        runCatching {
            if (!Taskbar.isTaskbarSupported()) return
            val t = Taskbar.getTaskbar()
            if (t.isSupported(Taskbar.Feature.ICON_BADGE_IMAGE_WINDOW)) t.setWindowIconBadge(f, if (n > 0) badgeImage(n) else null)
            else if (t.isSupported(Taskbar.Feature.ICON_BADGE_NUMBER)) t.setIconBadge(if (n > 0) n.toString() else null)
        }
    }
    private fun badgeImage(n: Int): BufferedImage {
        val img = BufferedImage(32, 32, BufferedImage.TYPE_INT_ARGB)
        val g = img.createGraphics()
        g.setRenderingHint(java.awt.RenderingHints.KEY_ANTIALIASING, java.awt.RenderingHints.VALUE_ANTIALIAS_ON)
        g.color = java.awt.Color(0xE5, 0x48, 0x4D); g.fillOval(0, 0, 32, 32)
        val s = if (n > 99) "99+" else n.toString()
        g.color = java.awt.Color.WHITE; g.font = java.awt.Font("Segoe UI", java.awt.Font.BOLD, if (s.length > 2) 12 else 17)
        val fm = g.fontMetrics; g.drawString(s, (32 - fm.stringWidth(s)) / 2, (32 - fm.height) / 2 + fm.ascent)
        g.dispose(); return img
    }
}

private fun appIcon(): BufferedImage = javax.imageio.ImageIO.read(Thread.currentThread().contextClassLoader.getResourceAsStream("icon.png"))

/** Данные приложения: %APPDATA%\Cipherion на Windows, ~/.config/cipherion на других системах. */
private fun dataDirectory(): File {
    System.getProperty("cipherion.data")?.let { return File(it).apply { mkdirs() } }
    val appData = System.getenv("APPDATA")
    return (if (appData != null) File(appData, "Cipherion") else File(System.getProperty("user.home"), ".config/cipherion")).apply { mkdirs() }
}
