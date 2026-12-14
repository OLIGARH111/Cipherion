package io.cipherion.app.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.HapticFeedbackConstants
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.MiniAppLaunch
import io.cipherion.app.data.miniAppData
import io.cipherion.app.data.miniAppStorage
import kotlinx.coroutines.launch
import org.json.JSONObject

// ---------- мини-приложение (public/miniapp.js; другая сторона — public/miniapps/sdk.js) ----------

private fun consentPrefs(context: Context) = context.getSharedPreferences("miniapps", Context.MODE_PRIVATE)

/**
 * Приложение бота открывается во фрейме внутри страницы-хозяина, как на сайте: SDK шлёт
 * window.parent.postMessage({cipherion:'webapp', type, payload}), хозяин передаёт запросы в Kotlin
 * и отвечает событиями theme_changed, viewport_changed, popup_closed, storage_result и т. д.
 *
 * Страница-хозяин получает адрес сервера Cipherion: встроенные приложения (/miniapps/…) сервер
 * разрешает показывать только во фрейме своего адреса (frame-ancestors 'self'). Сами встроенные
 * приложения, как на сайте, работают в песочнице без доступа к адресу Cipherion.
 */
@SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
@Composable
fun MiniAppScreen(launch: MiniAppLaunch, onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val consentKey = "ok:" + launch.botId.ifBlank { launch.botName }
    var allowed by remember { mutableStateOf(consentPrefs(context).getBoolean(consentKey, false)) }
    if (!allowed) {
        val where = if (launch.builtin) "Cipherion" else runCatching { Uri.parse(launch.url).host }.getOrNull() ?: launch.url
        AlertDialog(onDismissRequest = onClose, containerColor = MenuBg,
            title = { Text("Открыть мини-приложение «${launch.botName}»?", color = c.text) },
            text = { Text((if (launch.username.isNotBlank()) "Бот @${launch.username}" else "Бот") + " узнает ваше имя и username. Приложение работает на $where.", color = c.muted) },
            confirmButton = { TextButton({ consentPrefs(context).edit().putBoolean(consentKey, true).apply(); allowed = true }) { Text("Открыть", color = c.accent) } },
            dismissButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } })
        return
    }

    var mainButton by remember { mutableStateOf<JSONObject?>(null) }
    var backVisible by remember { mutableStateOf(false) }
    var confirmClose by remember { mutableStateOf(false) }
    var askClose by remember { mutableStateOf(false) }
    var popup by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }
    var menu by remember { mutableStateOf(false) }
    var web by remember { mutableStateOf<WebView?>(null) }
    val close = { if (confirmClose) askClose = true else onClose() }

    fun hex(color: Color) = "#%06x".format(android.graphics.Color.argb(255, (color.red * 255).toInt(), (color.green * 255).toInt(), (color.blue * 255).toInt()) and 0xffffff)
    val theme = remember(c) {
        JSONObject().put("color_scheme", if (c.light) "light" else "dark").put("bg_color", hex(c.bg)).put("secondary_bg_color", hex(mix(c.bg, Color.White, .06f)))
            .put("text_color", hex(c.text)).put("hint_color", hex(c.muted)).put("link_color", hex(c.accent)).put("button_color", hex(c.accent))
            .put("button_text_color", hex(c.onAccent)).put("header_bg_color", hex(c.bg)).put("destructive_text_color", "#ef4444")
    }
    fun send(event: String, payload: JSONObject = JSONObject()) {
        val msg = JSONObject().put("cipherion", "webapp").put("event", event).put("payload", payload)
        web?.post { web?.evaluateJavascript("(function(){var f=document.getElementById('app');if(f&&f.contentWindow)f.contentWindow.postMessage($msg,'*');})()", null) }
    }
    fun viewport() = web?.let { w -> send("viewport_changed", JSONObject().put("height", (w.height / w.resources.displayMetrics.density).toInt())
        .put("width", (w.width / w.resources.displayMetrics.density).toInt()).put("is_expanded", true).put("is_state_stable", true)) }
    BackHandler { if (backVisible) send("back_button_pressed") else close() }

    val bridge = remember {
        object {
            @JavascriptInterface fun post(raw: String) {
                val d = runCatching { JSONObject(raw) }.getOrNull() ?: return
                val p = d.optJSONObject("payload") ?: JSONObject()
                (context as? android.app.Activity)?.runOnUiThread {
                    when (d.optString("type")) {
                        "ready", "request_theme" -> { loading = false; send("theme_changed", JSONObject().put("theme_params", theme)); viewport() }
                        "expand", "request_viewport" -> viewport()
                        "close" -> onClose()
                        "main_button" -> mainButton = p.takeIf { it.optBoolean("is_visible") && it.optString("text").isNotBlank() }
                        "back_button" -> backVisible = p.optBoolean("is_visible")
                        "closing_behavior" -> confirmClose = p.optBoolean("need_confirmation")
                        "open_link" -> runCatching { val u = Uri.parse(p.optString("url")); if (u.scheme in setOf("http", "https")) context.startActivity(Intent(Intent.ACTION_VIEW, u)) }
                        "send_data" -> scope.act(context) { CipherionApp.repo.miniAppData(launch.queryId, p.optString("data")); onClose() }
                        "storage" -> scope.launch {
                            runCatching { CipherionApp.repo.miniAppStorage(launch.queryId, p) }
                                .onSuccess { r -> send("storage_result", JSONObject().put("req", d.opt("req")).put("result", r ?: JSONObject.NULL)) }
                                .onFailure { e -> send("storage_result", JSONObject().put("req", d.opt("req")).put("error", humanError(e))) }
                        }
                        "popup" -> popup = p
                        "haptic" -> web?.performHapticFeedback(if (p.optString("type") == "impact" || p.has("impact_style")) HapticFeedbackConstants.VIRTUAL_KEY else HapticFeedbackConstants.CONTEXT_CLICK)
                        else -> {}
                    }
                }
            }
        }
    }

    val origin = CipherionApp.repo.api.origin.trimEnd('/')
    val address = Uri.parse(launch.url).buildUpon().encodedFragment(
        "cipherionWebAppData=" + Uri.encode(launch.initData) + "&cipherionWebAppVersion=1.0&cipherionWebAppPlatform=android" +
            "&cipherionWebAppThemeParams=" + Uri.encode(theme.toString())).build().toString()
    val hostUrl = "$origin/miniapps/.android-host"
    val sandbox = "allow-scripts allow-forms allow-popups" + if (launch.builtin) "" else " allow-same-origin allow-popups-to-escape-sandbox"
    fun attr(v: String) = v.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;")
    val host = """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;overflow:hidden;background:${hex(c.bg)}}iframe{border:0;width:100%;height:100%;display:block}</style></head>
        <body><iframe id="app" src="${attr(address)}" referrerpolicy="no-referrer" sandbox="$sandbox" allow="autoplay; fullscreen; clipboard-write"></iframe>
        <script>addEventListener('message',function(e){var f=document.getElementById('app');if(!f||e.source!==f.contentWindow)return;var d=e.data;if(!d||d.cipherion!=='webapp'||!d.type)return;CipherionHost.post(JSON.stringify(d));});</script></body></html>"""

    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Column(Modifier.fillMaxSize().background(c.bg).statusBarsPadding().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(42.dp).clip(CircleShape).clickable { if (backVisible) send("back_button_pressed") else close() }, contentAlignment = Alignment.Center) {
                    Icon(if (backVisible) Icons.AutoMirrored.Filled.ArrowBack else Icons.Outlined.Close, if (backVisible) "Назад" else "Закрыть", tint = c.text)
                }
                Column(Modifier.weight(1f).padding(start = 6.dp)) {
                    Text(launch.botName, color = c.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                    Text("мини-приложение" + if (launch.username.isNotBlank()) " · @${launch.username}" else "", color = c.muted, fontSize = 12.sp, maxLines = 1)
                }
                Box {
                    Box(Modifier.size(42.dp).clip(CircleShape).clickable { menu = true }, contentAlignment = Alignment.Center) { Icon(Icons.Outlined.MoreVert, "Меню", tint = c.text) }
                    DropdownMenu(menu, { menu = false }, containerColor = MenuBg) {
                        DropdownMenuItem({ Text("Перезагрузить", color = c.text) }, { menu = false; loading = true; web?.loadUrl(hostUrl) })
                        if (!launch.builtin) DropdownMenuItem({ Text("Открыть в браузере", color = c.text) }, { menu = false; runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(launch.url))) } })
                        DropdownMenuItem({ Text("Закрыть", color = c.text) }, { menu = false; onClose() })
                    }
                }
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                AndroidView(factory = { ctx ->
                    WebView(ctx).apply {
                        setBackgroundColor(android.graphics.Color.parseColor(hex(c.bg)))
                        settings.javaScriptEnabled = true; settings.domStorageEnabled = true
                        settings.mediaPlaybackRequiresUserGesture = false
                        webChromeClient = WebChromeClient()
                        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                        webViewClient = object : WebViewClient() {
                            override fun onPageFinished(view: WebView?, url: String?) { view?.postDelayed({ loading = false }, 1500) }
                            // Страницу-хозяина отдаём сами по настоящему адресу Cipherion: страница из
                            // loadDataWithBaseURL для проверки frame-ancestors 'self' «чужая», и фрейм
                            // встроенного приложения оставался белым.
                            override fun shouldInterceptRequest(view: WebView?, request: android.webkit.WebResourceRequest?): android.webkit.WebResourceResponse? =
                                if (request?.isForMainFrame == true && request.url.toString() == hostUrl)
                                    android.webkit.WebResourceResponse("text/html", "utf-8", 200, "OK", mapOf("Cache-Control" to "no-store"), host.byteInputStream())
                                else null
                        }
                        addJavascriptInterface(bridge, "CipherionHost")
                        loadUrl(hostUrl)
                        addOnLayoutChangeListener { _, _, top, _, bottom, _, oldTop, _, oldBottom -> if (bottom - top != oldBottom - oldTop) viewport() }
                        web = this
                    }
                }, onRelease = { it.destroy() }, modifier = Modifier.fillMaxSize())
                if (loading) CircularProgressIndicator(color = c.accent, modifier = Modifier.align(Alignment.Center).size(36.dp))
            }
            mainButton?.let { b ->
                val bg = b.optString("color").takeIf { Regex("^#[0-9a-fA-F]{6}$").matches(it) }?.let { Color(android.graphics.Color.parseColor(it)) } ?: c.accent
                val fg = b.optString("text_color").takeIf { Regex("^#[0-9a-fA-F]{6}$").matches(it) }?.let { Color(android.graphics.Color.parseColor(it)) } ?: c.onAccent
                val active = b.optBoolean("is_active", true)
                Box(Modifier.fillMaxWidth().padding(10.dp).height(48.dp).clip(RoundedCornerShape(14.dp)).background(if (active) bg else bg.copy(alpha = .5f))
                    .clickable(enabled = active && !b.optBoolean("is_progress_visible")) { send("main_button_pressed") }, contentAlignment = Alignment.Center) {
                    if (b.optBoolean("is_progress_visible")) CircularProgressIndicator(color = fg, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                    else Text(b.optString("text"), color = fg, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        popup?.let { p ->
            val buttons = p.optJSONArray("buttons")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty().ifEmpty { listOf(JSONObject().put("id", "ok").put("type", "ok")) }
            fun label(b: JSONObject) = b.optString("text").ifBlank { when (b.optString("type")) { "ok" -> "OK"; "cancel" -> "Отмена"; "close" -> "Закрыть"; else -> b.optString("id") } }
            fun done(id: String?) { popup = null; send("popup_closed", JSONObject().put("button_id", id ?: JSONObject.NULL)) }
            AlertDialog(onDismissRequest = { done(null) }, containerColor = MenuBg,
                title = p.optString("title").takeIf { it.isNotBlank() }?.let { t -> { Text(t, color = c.text) } },
                text = { Text(p.optString("message"), color = c.text) },
                confirmButton = { Row { buttons.forEach { b -> TextButton({ done(b.optString("id")) }) { Text(label(b), color = if (b.optString("type") == "destructive") c.danger else c.accent) } } } })
        }
        if (askClose) AlertDialog(onDismissRequest = { askClose = false }, containerColor = MenuBg,
            title = { Text("Закрыть мини-приложение?", color = c.text) }, text = { Text("Несохранённые изменения могут пропасть.", color = c.muted) },
            confirmButton = { TextButton({ askClose = false; onClose() }) { Text("Закрыть", color = c.danger) } },
            dismissButton = { TextButton({ askClose = false }) { Text("Отмена", color = c.muted) } })
    }
}
