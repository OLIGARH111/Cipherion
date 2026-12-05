package io.cipherion.app.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import coil.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.LinkPreview
import io.cipherion.app.data.Message
import io.cipherion.app.data.MiniAppLaunch
import io.cipherion.app.data.cachedPreview
import io.cipherion.app.data.hasCachedPreview
import io.cipherion.app.data.launchMiniApp
import io.cipherion.app.data.linkPreview
import io.cipherion.app.data.miniAppData
import io.cipherion.app.data.miniAppStorage
import io.cipherion.app.data.pressButton
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/*
 * Форматирование сообщений как public/rich-text.js: **жирный**, __курсив__, ~~зачёркнутый~~,
 * `код`, ```блок кода```, ||спойлер||, ссылки и @упоминания. Маркеры остаются в тексте,
 * поэтому шифруются и синхронизируются как обычный текст.
 */

val UrlPattern = Regex("""\bhttps?://[^\s<>"'«»]+[^\s<>"'«».,;:!?)\]}]""", RegexOption.IGNORE_CASE)

/** Первая ссылка вне кода — для карточки превью. */
fun firstUrl(text: String): String? = UrlPattern.find(text.replace(Regex("```[\\s\\S]*?```"), "").replace(Regex("`[^`\\n]*`"), ""))?.value

/** Текст без маркеров — для списка чатов и уведомлений. */
fun plainText(text: String): String = text.replace(Regex("```(?:[a-z0-9_+-]{1,20}\\n)?([\\s\\S]+?)```", RegexOption.IGNORE_CASE), "$1")
    .replace(Regex("`([^`\\n]+)`"), "$1").replace(Regex("\\|\\|(?=\\S)([\\s\\S]*?\\S)\\|\\|"), "▒▒▒")
    .replace(Regex("\\*\\*(?=\\S)([\\s\\S]*?\\S)\\*\\*"), "$1").replace(Regex("__(?=\\S)([\\s\\S]*?\\S)__"), "$1").replace(Regex("~~(?=\\S)([\\s\\S]*?\\S)~~"), "$1")

private sealed interface Token { val start: Int; val end: Int }
private data class Styled(override val start: Int, override val end: Int, val inner: String, val kind: String) : Token

private val rules = listOf(
    "pre" to Regex("```(?:[a-z0-9_+-]{1,20}\\n)?([\\s\\S]+?)```", RegexOption.IGNORE_CASE),
    "code" to Regex("`([^`\\n]+)`"),
    "url" to UrlPattern,
    "b" to Regex("\\*\\*(?=\\S)([\\s\\S]*?\\S)\\*\\*"),
    "i" to Regex("__(?=\\S)([\\s\\S]*?\\S)__"),
    "s" to Regex("~~(?=\\S)([\\s\\S]*?\\S)~~"),
    "spoiler" to Regex("\\|\\|(?=\\S)([\\s\\S]*?\\S)\\|\\|"),
    "mention" to Regex("(?<![\\w@&])@([a-zA-Z0-9_]{3,32})\\b"),
)

/** Первый по позиции маркер; при равенстве — по порядку правил (код раньше остального). */
private fun nextToken(s: String, from: Int): Styled? {
    var best: Styled? = null
    for ((kind, re) in rules) {
        val m = re.find(s, from) ?: continue
        if (best == null || m.range.first < best.start) best = Styled(m.range.first, m.range.last + 1, if (kind == "url" || kind == "mention") m.value else m.groupValues[1], kind)
    }
    return best
}

fun richAnnotated(text: String, accent: Color, codeBg: Color, revealed: Set<Int>, onSpoiler: (Int) -> Unit, onMention: (String) -> Unit): AnnotatedString = buildAnnotatedString {
    var spoilerIndex = 0
    fun appendStyled(s: String, base: SpanStyle?) {
        var pos = 0
        while (pos < s.length) {
            val t = nextToken(s, pos)
            if (t == null) { if (base != null) pushStyle(base); append(s.substring(pos)); if (base != null) pop(); return }
            if (t.start > pos) { if (base != null) pushStyle(base); append(s.substring(pos, t.start)); if (base != null) pop() }
            when (t.kind) {
                "pre", "code" -> { pushStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = codeBg)); append(if (t.kind == "pre") t.inner.trim('\n') else t.inner); pop() }
                "url" -> {
                    pushLink(LinkAnnotation.Url(t.inner, TextLinkStyles(SpanStyle(color = accent, textDecoration = TextDecoration.Underline))))
                    append(if (t.inner.length > 80) t.inner.take(77) + "…" else t.inner); pop()
                }
                "mention" -> {
                    val name = t.inner.drop(1)
                    pushLink(LinkAnnotation.Clickable("@$name", TextLinkStyles(SpanStyle(color = accent, fontWeight = FontWeight.SemiBold))) { onMention(name) })
                    append(t.inner); pop()
                }
                "spoiler" -> {
                    val i = spoilerIndex++
                    if (i in revealed) appendStyled(t.inner, SpanStyle(background = codeBg))
                    else {
                        pushLink(LinkAnnotation.Clickable("spoiler-$i", TextLinkStyles(SpanStyle(color = Color.Transparent, background = accent.copy(alpha = .35f)))) { onSpoiler(i) })
                        append(t.inner); pop()
                    }
                }
                else -> appendStyled(t.inner, when (t.kind) {
                    "b" -> SpanStyle(fontWeight = FontWeight.Bold)
                    "i" -> SpanStyle(fontStyle = FontStyle.Italic)
                    else -> SpanStyle(textDecoration = TextDecoration.LineThrough)
                }.let { if (base != null) base.merge(it) else it })
            }
            pos = t.end
        }
    }
    appendStyled(text, null)
}

@Composable
fun RichText(text: String, color: Color, fontSize: Int, modifier: Modifier = Modifier, italic: Boolean = false, onTextLayout: (TextLayoutResult) -> Unit = {}) {
    val c = LocalCipher.current
    var revealed by remember(text) { mutableStateOf(setOf<Int>()) }
    var mention by remember { mutableStateOf<String?>(null) }
    val annotated = remember(text, revealed, c.accent) {
        richAnnotated(text, c.accent, color.copy(alpha = .12f), revealed, { revealed = revealed + it }, { mention = it })
    }
    Text(annotated, color = color, fontSize = fontSize.sp, lineHeight = (fontSize * 1.4f).sp, modifier = modifier,
        fontStyle = if (italic) FontStyle.Italic else null, onTextLayout = onTextLayout)
    mention?.let { name -> MentionDialog(name) { mention = null } }
}

/** Касание @username: открыть личный чат с этим человеком. */
@Composable
private fun MentionDialog(username: String, onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    AlertDialog(onDismissRequest = onClose, containerColor = MenuBg, title = { Text("@$username", color = c.text) },
        text = { Text("Открыть личный чат с этим пользователем?", color = c.muted) },
        confirmButton = {
            TextButton({
                onClose()
                scope.act(context) {
                    val repo = CipherionApp.repo
                    val u = repo.searchUsers(username).firstOrNull { it.username.equals(username, true) } ?: error("Пользователь @$username не найден")
                    val chat = repo.openDirect(u.id) ?: error("Не удалось открыть чат")
                    pendingOpenChat = chat.id
                }
            }) { Text("Написать", color = c.accent) }
        },
        dismissButton = { TextButton(onClose) { Text("Отмена", color = c.muted) } })
}

/** Чат, который нужно открыть из глубины интерфейса (упоминание, приглашение). Его читает ChatListScreen. */
internal var pendingOpenChat by mutableStateOf<String?>(null)

// ---------- карточка превью ссылки (link-cards.js) ----------

@Composable
fun LinkPreviewCard(url: String, mine: Boolean, width: androidx.compose.ui.unit.Dp) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val preview by produceState(cachedPreview(url), url) { if (!hasCachedPreview(url)) value = CipherionApp.repo.linkPreview(url) }
    val p: LinkPreview = preview ?: return
    Row(Modifier.padding(top = 6.dp).width(width).clip(RoundedCornerShape(10.dp)).background((if (mine) Color.White else c.accent).copy(alpha = .08f))
        .clickable { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(p.url))) } }) {
        Box(Modifier.width(3.dp).height(if (p.image != null && p.large) 200.dp else 72.dp).background(c.accent))
        Column(Modifier.padding(8.dp)) {
            if (p.site.isNotBlank()) Text(p.site, color = c.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            if (p.title.isNotBlank()) Text(p.title, color = if (mine) c.outText else c.text, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (p.description.isNotBlank()) Text(p.description, color = if (mine) c.outText.copy(alpha = .8f) else c.muted, fontSize = 12.5.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
            if (p.image != null && p.large) AsyncImage(p.image, null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop,
                modifier = Modifier.padding(top = 6.dp).fillMaxWidth().height(110.dp).clip(RoundedCornerShape(8.dp)))
        }
    }
}

// ---------- кнопки под сообщениями ботов (bot-buttons.js) ----------

@Composable
fun BotButtons(m: Message) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val rows = m.raw?.optJSONObject("markup")?.optJSONArray("inline_keyboard") ?: return
    var answer by remember { mutableStateOf<JSONObject?>(null) }
    var app by remember { mutableStateOf<MiniAppLaunch?>(null) }
    var openUrl by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf<String?>(null) }
    Column(Modifier.padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for (r in 0 until rows.length()) {
            val row = rows.optJSONArray(r) ?: continue
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (i in 0 until row.length()) {
                    val b = row.optJSONObject(i) ?: continue
                    val label = b.optString("text") + when { b.has("web_app") -> " ⧉"; b.has("url") -> " ↗"; else -> "" }
                    val key = "$r:$i"
                    Box(Modifier.weight(1f).height(40.dp).clip(RoundedCornerShape(12.dp)).background(c.glass).border(1.dp, c.hairline, RoundedCornerShape(12.dp))
                        .clickable(enabled = busy == null) {
                            when {
                                b.has("web_app") -> scope.act(context) { app = CipherionApp.repo.launchMiniApp(m.userId, m.id, b.optJSONObject("web_app")?.optString("url")) }
                                b.has("url") -> openUrl = b.optString("url")
                                else -> { busy = key; scope.launch {
                                    runCatching { CipherionApp.repo.pressButton(m.id, b.optString("callback_data")) }
                                        .onSuccess { a -> if (a.optString("url").isNotBlank()) openUrl = a.optString("url") else if (a.optBoolean("show_alert")) answer = a else a.optString("text").ifBlank { null }?.let { toastText(context, it) } }
                                        .onFailure { toastText(context, humanError(it)) }
                                    busy = null
                                } }
                            }
                        }, contentAlignment = Alignment.Center) {
                        Text(if (busy == key) "…" else label, color = c.accent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 8.dp))
                    }
                }
            }
        }
    }
    answer?.let { a ->
        AlertDialog(onDismissRequest = { answer = null }, containerColor = MenuBg, text = { Text(a.optString("text"), color = c.text) },
            confirmButton = { TextButton({ answer = null }) { Text("OK", color = c.accent) } })
    }
    openUrl?.let { u ->
        AlertDialog(onDismissRequest = { openUrl = null }, containerColor = MenuBg, title = { Text("Открыть ссылку?", color = c.text) },
            text = { Text(runCatching { Uri.parse(u).host }.getOrNull() ?: u, color = c.muted) },
            confirmButton = { TextButton({ openUrl = null; runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u))) } }) { Text("Открыть", color = c.accent) } },
            dismissButton = { TextButton({ openUrl = null }) { Text("Отмена", color = c.muted) } })
    }
    app?.let { l -> MiniAppScreen(l) { app = null } }
}

// ---------- мини-приложение (miniapp.js) ----------

/**
 * Приложение бота открывается во фрейме внутри локальной страницы-хозяина, как на сайте:
 * оно шлёт window.parent.postMessage({cipherion:'webapp', type, payload}), хозяин передаёт
 * запросы в Kotlin и отвечает событиями theme_changed, viewport_changed, storage_result.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun MiniAppScreen(launch: MiniAppLaunch, onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf(launch.botName) }
    var mainButton by remember { mutableStateOf<JSONObject?>(null) }
    var web by remember { mutableStateOf<WebView?>(null) }
    BackHandler(onBack = onClose)
    fun hex(color: Color) = "#%06x".format(android.graphics.Color.argb(255, (color.red * 255).toInt(), (color.green * 255).toInt(), (color.blue * 255).toInt()) and 0xffffff)
    val theme = remember(c) {
        JSONObject().put("color_scheme", if (c.light) "light" else "dark").put("bg_color", hex(c.bg)).put("secondary_bg_color", hex(mix(c.bg, Color.White, .06f)))
            .put("text_color", hex(c.text)).put("hint_color", hex(c.muted)).put("link_color", hex(c.accent)).put("button_color", hex(c.accent))
            .put("button_text_color", hex(c.onAccent)).put("header_bg_color", hex(c.bg)).put("destructive_text_color", "#ef4444")
    }
    fun send(event: String, payload: JSONObject = JSONObject()) {
        val msg = JSONObject().put("cipherion", "webapp").put("event", event).put("payload", payload)
        web?.post { web?.evaluateJavascript("document.getElementById('app').contentWindow.postMessage($msg,'*')", null) }
    }
    val bridge = remember {
        object {
            @JavascriptInterface fun post(raw: String) {
                val d = runCatching { JSONObject(raw) }.getOrNull() ?: return
                val p = d.optJSONObject("payload") ?: JSONObject()
                (context as? android.app.Activity)?.runOnUiThread {
                    when (d.optString("type")) {
                        "ready", "request_theme" -> { send("theme_changed", JSONObject().put("theme_params", theme)); send("viewport_changed", JSONObject().put("height", web?.height ?: 0).put("is_expanded", true).put("is_state_stable", true)) }
                        "expand", "request_viewport" -> send("viewport_changed", JSONObject().put("height", web?.height ?: 0).put("is_expanded", true).put("is_state_stable", true))
                        "close" -> onClose()
                        "main_button" -> mainButton = p.takeIf { it.optBoolean("is_visible") && it.optString("text").isNotBlank() }
                        "open_link" -> runCatching { val u = Uri.parse(p.optString("url")); if (u.scheme in setOf("http", "https")) context.startActivity(Intent(Intent.ACTION_VIEW, u)) }
                        "send_data" -> scope.act(context) { CipherionApp.repo.miniAppData(launch.queryId, p.optString("data")); onClose() }
                        "storage" -> scope.launch {
                            runCatching { CipherionApp.repo.miniAppStorage(launch.queryId, p) }
                                .onSuccess { r -> send("storage_result", JSONObject().put("req", d.opt("req")).put("result", r ?: JSONObject.NULL)) }
                                .onFailure { e -> send("storage_result", JSONObject().put("req", d.opt("req")).put("error", humanError(e))) }
                        }
                        "popup" -> toastText(context, p.optString("message").ifBlank { p.optString("title") })
                        "haptic" -> {}
                        "header_color", "background_color", "back_button", "closing_behavior" -> {}
                    }
                }
            }
        }
    }
    val src = launch.url + "#cipherionWebAppData=" + Uri.encode(launch.initData) + "&cipherionWebAppThemeParams=" + Uri.encode(theme.toString())
    val host = """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:${hex(c.bg)}}iframe{border:0;width:100%;height:100%}</style></head>
        <body><iframe id="app" src="${src.replace("\"", "&quot;")}" allow="clipboard-write; geolocation; camera; microphone"></iframe>
        <script>addEventListener('message',function(e){var d=e.data;if(!d||d.cipherion!=='webapp'||!d.type)return;CipherionHost.post(JSON.stringify(d));});</script></body></html>"""
    androidx.compose.ui.window.Dialog(onDismissRequest = onClose, properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Column(Modifier.fillMaxSize().background(c.bg).statusBarsPadding().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(40.dp).clip(CircleShape).clickable(onClick = onClose), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Close, "Закрыть", tint = c.text) }
                Text(title, color = c.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 8.dp))
            }
            AndroidView(factory = { ctx ->
                WebView(ctx).apply {
                    settings.javaScriptEnabled = true; settings.domStorageEnabled = true
                    webViewClient = WebViewClient()
                    addJavascriptInterface(bridge, "CipherionHost")
                    loadDataWithBaseURL("https://cipherion-miniapp.invalid/", host, "text/html", "utf-8", null)
                    web = this
                }
            }, onRelease = { it.destroy() }, modifier = Modifier.weight(1f).fillMaxWidth())
            mainButton?.let { b ->
                Box(Modifier.fillMaxWidth().padding(10.dp).height(48.dp).clip(RoundedCornerShape(14.dp)).background(c.accent)
                    .clickable(enabled = b.optBoolean("is_active", true)) { send("main_button_pressed") }, contentAlignment = Alignment.Center) {
                    Text(b.optString("text"), color = c.onAccent, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Suppress("unused") private fun JSONArray.isEmptyArray() = length() == 0
