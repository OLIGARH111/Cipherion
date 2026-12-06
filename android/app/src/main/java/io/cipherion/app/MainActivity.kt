package io.cipherion.app

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import io.cipherion.app.data.Repository
import io.cipherion.app.ui.AuthScreen
import io.cipherion.app.ui.ChatListScreen
import io.cipherion.app.ui.ChatScreen
import io.cipherion.app.ui.CipherionTheme
import io.cipherion.app.ui.isLightTheme
import io.cipherion.app.ui.themeColors
import io.cipherion.app.ui.LocalCipher

class MainActivity : ComponentActivity() {
    private var openChat by mutableStateOf<String?>(null)
    private var shared by mutableStateOf<String?>(null)
    private var sharedUris by mutableStateOf<List<android.net.Uri>>(emptyList())

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT), navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        handle(intent)
        if (savedInstanceState == null) io.cipherion.app.ui.Passcode.onLaunch(this)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        val repo = CipherionApp.repo
        setContent {
            val settings by repo.settings.collectAsState()
            val dark = !isLightTheme(settings)
            val colors = androidx.compose.runtime.remember(settings) { themeColors(settings) }
            LaunchedEffect(dark) {
                val bars = if (dark) SystemBarStyle.dark(android.graphics.Color.TRANSPARENT) else SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
                enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
            }
            CipherionTheme(colors) { androidx.compose.runtime.CompositionLocalProvider(io.cipherion.app.ui.LocalMessageFont provides settings.optInt("fontSize", 15).coerceIn(12, 20)) {
                val c = LocalCipher.current
                val auth by repo.auth.collectAsState()
                var current by rememberSaveable { mutableStateOf<String?>(null) }
                var draft by rememberSaveable { mutableStateOf<String?>(null) }
                var files by androidx.compose.runtime.remember { mutableStateOf<List<android.net.Uri>>(emptyList()) }
                LaunchedEffect(openChat) { openChat?.let { current = it; openChat = null } }
                LaunchedEffect(current) { current?.let { Notifications.clear(this@MainActivity, it) } }
                Box(Modifier.fillMaxSize().background(c.bg)) {
                    if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.SeasonBackdrop()
                    when (auth) {
                        Repository.Auth.Unknown -> Unit
                        Repository.Auth.SignedOut -> AuthScreen()
                        is Repository.Auth.SignedIn -> AnimatedContent(current, label = "nav", transitionSpec = {
                            if (targetState != null) (slideInHorizontally(tween(220)) { it } + fadeIn(tween(220))) togetherWith (slideOutHorizontally(tween(220)) { -it / 4 } + fadeOut(tween(220)))
                            else (slideInHorizontally(tween(220)) { -it / 4 } + fadeIn(tween(220))) togetherWith (slideOutHorizontally(tween(220)) { it } + fadeOut(tween(220)))
                        }) { chat ->
                            if (chat == null) ChatListScreen(onOpen = { id -> draft = shared?.ifBlank { null }; files = sharedUris; shared = null; sharedUris = emptyList(); current = id },
                                sharedText = shared, onShareDone = { shared = null; sharedUris = emptyList() })
                            else ChatScreen(chat, draft, files, onBack = { current = null; draft = null; files = emptyList() })
                        }
                    }
                    if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.CallOverlay()
                    if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.SeasonOverlay()
                    if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.UpdatePrompt()
                    io.cipherion.app.ui.EffectOverlay()
                    if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.pendingTransfer?.let { io.cipherion.app.ui.TransferLinkDialog(it) { io.cipherion.app.ui.pendingTransfer = null } }
                    if (auth is Repository.Auth.SignedIn) io.cipherion.app.ui.pendingInvite?.let { (id, key) -> io.cipherion.app.ui.JoinCommunityDialog(id, key) { chat -> io.cipherion.app.ui.pendingInvite = null; chat?.let { current = it } } }
                    if (auth is Repository.Auth.SignedIn && io.cipherion.app.ui.Passcode.locked) io.cipherion.app.ui.PasscodeLock()
                }
                // Входящий звонок показываем и поверх экрана блокировки.
                val call by io.cipherion.app.data.Calls.ui.collectAsState()
                val ringing = call?.phase == io.cipherion.app.data.Calls.Phase.INCOMING
                LaunchedEffect(ringing) {
                    if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(ringing); setTurnScreenOn(ringing) }
                }
            } }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    private fun handle(intent: Intent?) {
        intent ?: return
        intent.getStringExtra("chat")?.let { openChat = it }
        // Ссылка-приглашение: https://<сайт>/#community=<id>&invite=<ключ>
        intent.data?.fragment?.let { f ->
            val q = f.split('&').mapNotNull { p -> p.split('=', limit = 2).takeIf { it.size == 2 }?.let { it[0] to android.net.Uri.decode(it[1]) } }.toMap()
            val community = q["community"]; val invite = q["invite"]
            if (community != null && invite != null) io.cipherion.app.ui.pendingInvite = community to invite
            // QR-код переноса истории, отсканированный камерой телефона: #e2e-transfer=<код>&k=<ключ>
            val transfer = q["e2e-transfer"]; val k = q["k"]
            if (transfer != null && k != null) io.cipherion.app.ui.pendingTransfer = transfer to k
        }
        if (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE) {
            val uris = if (intent.action == Intent.ACTION_SEND) listOfNotNull(intentUri(intent)) else intentUris(intent)
            if (uris.isNotEmpty()) { sharedUris = uris.take(10); shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.take(4096) ?: "" }
            else intent.getStringExtra(Intent.EXTRA_TEXT)?.let { shared = it.take(4096) }
        }
    }

    @Suppress("DEPRECATION")
    private fun intentUri(i: Intent): android.net.Uri? = if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, android.net.Uri::class.java) else i.getParcelableExtra(Intent.EXTRA_STREAM)
    @Suppress("DEPRECATION")
    private fun intentUris(i: Intent): List<android.net.Uri> = (if (Build.VERSION.SDK_INT >= 33) i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, android.net.Uri::class.java) else i.getParcelableArrayListExtra(Intent.EXTRA_STREAM)).orEmpty()

}
