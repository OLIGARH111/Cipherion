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
import io.cipherion.app.ui.LocalCipher

class MainActivity : ComponentActivity() {
    private var openChat by mutableStateOf<String?>(null)
    private var shared by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT), navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        handle(intent)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        val repo = CipherionApp.repo
        setContent {
            CipherionTheme {
                val c = LocalCipher.current
                val auth by repo.auth.collectAsState()
                var current by rememberSaveable { mutableStateOf<String?>(null) }
                var draft by rememberSaveable { mutableStateOf<String?>(null) }
                LaunchedEffect(openChat) { openChat?.let { current = it; openChat = null } }
                LaunchedEffect(current) { current?.let { Notifications.clear(this@MainActivity, it) } }
                Box(Modifier.fillMaxSize().background(c.bg)) {
                    when (auth) {
                        Repository.Auth.Unknown -> Unit
                        Repository.Auth.SignedOut -> AuthScreen()
                        is Repository.Auth.SignedIn -> AnimatedContent(current, label = "nav", transitionSpec = {
                            if (targetState != null) (slideInHorizontally(tween(220)) { it } + fadeIn(tween(220))) togetherWith (slideOutHorizontally(tween(220)) { -it / 4 } + fadeOut(tween(220)))
                            else (slideInHorizontally(tween(220)) { -it / 4 } + fadeIn(tween(220))) togetherWith (slideOutHorizontally(tween(220)) { it } + fadeOut(tween(220)))
                        }) { chat ->
                            if (chat == null) ChatListScreen(onOpen = { id -> draft = shared; shared = null; current = id }, sharedText = shared, onShareDone = { shared = null })
                            else ChatScreen(chat, draft, onBack = { current = null; draft = null })
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    private fun handle(intent: Intent?) {
        intent ?: return
        intent.getStringExtra("chat")?.let { openChat = it }
        if (intent.action == Intent.ACTION_SEND) intent.getStringExtra(Intent.EXTRA_TEXT)?.let { shared = it.take(4096) }
    }
}
