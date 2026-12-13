package io.cipherion.app.ui

import android.content.Context
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Обновления внутри приложения, как в Android-версии: новые версии публикуются релизами GitHub с тегом
 * desktop-v<версия> и установщиком Cipherion-Setup-<версия>.exe. Приложение сравнивает версию, скачивает
 * установщик (сверяя SHA-256, который сообщает GitHub), тихо ставит его поверх и запускается снова.
 * Данные (вход, ключи, кэш) лежат отдельно, в %APPDATA%\Cipherion, и сохраняются.
 */
object Updater {
    private const val RELEASES = "https://api.github.com/repos/oligarh111/cipherion/releases?per_page=15"
    private const val CHECK_EVERY = 6 * 60 * 60 * 1000L

    data class Release(val version: String, val notes: String, val url: String, val size: Long, val sha256: String? = null)

    /** Найденное обновление: показывается окном, пока его не установят или не отложат. */
    var available by mutableStateOf<Release?>(null)
    /** Ход загрузки 0..1, null — не качаем. */
    var progress by mutableStateOf<Float?>(null)
    var error by mutableStateOf<String?>(null)

    // Отдельный клиент без cookie сессии Cipherion: запросы идут к GitHub.
    private val http by lazy { OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build() }

    /** "1.10" > "1.9"; суффиксы вроде "-beta" отбрасываются. */
    fun newer(a: String, b: String): Boolean {
        fun parts(v: String) = v.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
        val x = parts(a); val y = parts(b)
        for (i in 0 until maxOf(x.size, y.size)) {
            val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
            if (d != 0) return d > 0
        }
        return false
    }

    /** Самый новый релиз desktop-v* с установщиком .exe из ответа GitHub, или null. */
    fun pick(json: JSONArray): Release? = (0 until json.length()).mapNotNull { json.optJSONObject(it) }
        .filter { !it.optBoolean("draft") && !it.optBoolean("prerelease") && it.optString("tag_name").startsWith("desktop-v") }
        .mapNotNull { r ->
            val assets = r.optJSONArray("assets") ?: return@mapNotNull null
            val exe = (0 until assets.length()).mapNotNull { assets.optJSONObject(it) }.firstOrNull { it.optString("name").endsWith(".exe", ignoreCase = true) } ?: return@mapNotNull null
            val sha = Regex("^sha256:([a-f0-9]{64})$", RegexOption.IGNORE_CASE).find(exe.optString("digest"))?.groupValues?.get(1)?.lowercase()
            Release(r.optString("tag_name").removePrefix("desktop-v"), r.optString("body").trim(), exe.optString("browser_download_url"), exe.optLong("size"), sha)
        }
        .reduceOrNull { best, r -> if (newer(r.version, best.version)) r else best }

    /** Проверить обновление. [force] — по кнопке, без паузы между проверками и с ответом «последняя версия». */
    suspend fun check(context: Context, force: Boolean = false): Release? {
        val prefs = context.getSharedPreferences("ui", Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        if (!force && now - prefs.getLong("update-checked", 0) < CHECK_EVERY) return null
        val release = withContext(Dispatchers.IO) {
            http.newCall(Request.Builder().url(RELEASES).header("Accept", "application/vnd.github+json").build()).execute().use { res ->
                if (!res.isSuccessful) error("GitHub ответил ${res.code}")
                pick(JSONArray(res.body!!.string()))
            }
        }
        prefs.edit().putLong("update-checked", now).apply()
        val fresh = release?.takeIf { newer(it.version, BuildConfig.VERSION_NAME) }
        // «Позже» прячет окно для этой версии до следующего запуска проверки по кнопке.
        if (fresh != null && (force || prefs.getString("update-skipped", null) != fresh.version)) available = fresh
        return fresh
    }

    fun later(context: Context) {
        available?.let { context.getSharedPreferences("ui", Context.MODE_PRIVATE).edit().putString("update-skipped", it.version).apply() }
        available = null
    }

    private fun file(context: Context, r: Release) = File(File(context.cacheDir, "updates").apply { mkdirs() }, "Cipherion-Setup-${r.version}.exe")

    /** Скачать установщик (с ходом загрузки), проверить и запустить. */
    suspend fun download(context: Context, r: Release) {
        error = null
        val target = file(context, r)
        if (!(target.exists() && (r.size <= 0 || target.length() == r.size))) {
            progress = 0f
            try {
                withContext(Dispatchers.IO) {
                    target.parentFile?.listFiles()?.forEach { it.delete() } // старые версии
                    val part = File(target.path + ".part")
                    http.newCall(Request.Builder().url(r.url).build()).execute().use { res ->
                        if (!res.isSuccessful) error("Не удалось скачать обновление (${res.code})")
                        val body = res.body!!
                        val total = body.contentLength().takeIf { it > 0 } ?: r.size
                        body.byteStream().use { input ->
                            part.outputStream().use { out ->
                                val buf = ByteArray(64 * 1024); var done = 0L
                                while (true) {
                                    val n = input.read(buf); if (n < 0) break
                                    out.write(buf, 0, n); done += n
                                    if (total > 0) progress = (done.toFloat() / total).coerceIn(0f, 1f)
                                }
                            }
                        }
                    }
                    if (r.sha256 != null) {
                        val md = java.security.MessageDigest.getInstance("SHA-256")
                        part.inputStream().use { i -> val b = ByteArray(64 * 1024); while (true) { val n = i.read(b); if (n < 0) break; md.update(b, 0, n) } }
                        if (md.digest().joinToString("") { "%02x".format(it) } != r.sha256) { part.delete(); error("Файл обновления повреждён, попробуйте ещё раз") }
                    }
                    if (!part.renameTo(target)) error("Не удалось сохранить обновление")
                }
            } catch (e: Exception) {
                error = e.message ?: "Не удалось скачать обновление"; progress = null; return
            }
        }
        progress = null
        install(context, target)
    }

    fun canInstall(context: Context) = true
    fun allowInstalls(context: Context) {}

    /** Тихая установка поверх (/S); ключ /RUN запускает Cipherion сразу после неё. Приложение закрывается. */
    private fun install(context: Context, exe: File) {
        ProcessBuilder(exe.path, "/S", "/RUN").start()
        io.cipherion.app.DesktopHooks.quit()
    }
}

/** Проверка при запуске и окно «Доступно обновление». */
@Composable
fun UpdatePrompt() {
    val context = LocalContext.current
    val c = LocalCipher.current
    val scope = rememberCoroutineScope()
    // При запуске и потом каждые 6 часов, пока приложение открыто.
    LaunchedEffect(Unit) { while (true) { runCatching { Updater.check(context) }; kotlinx.coroutines.delay(60 * 60 * 1000L) } }
    val r = Updater.available ?: return
    val loading = Updater.progress
    AlertDialog(onDismissRequest = { if (loading == null) Updater.later(context) }, containerColor = MenuBg,
        title = { Text("Доступна версия ${r.version}", color = c.text) },
        text = {
            Column {
                Text("Сейчас установлена ${BuildConfig.VERSION_NAME}." + if (r.size > 0) " Размер обновления — ${r.size / 1_000_000} МБ." else "", color = c.muted, fontSize = 13.sp)
                if (r.notes.isNotBlank()) Column(Modifier.padding(top = 10.dp).heightIn(max = 260.dp).verticalScroll(rememberScrollState())) {
                    RichText(r.notes.replace(Regex("^#+\\s*", RegexOption.MULTILINE), ""), c.text, 14)
                }
                if (loading != null) {
                    LinearProgressIndicator(progress = { loading }, color = c.accent, modifier = Modifier.padding(top = 14.dp).fillMaxWidth())
                    Text("Загрузка… ${(loading * 100).toInt()}%", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
                }
                Updater.error?.let { Text(it, color = c.danger, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp)) }
            }
        },
        confirmButton = {
            TextButton({
                if (!Updater.canInstall(context)) Updater.allowInstalls(context)
                else scope.launch { Updater.download(context, r) }
            }, enabled = loading == null) { Text(if (Updater.error != null) "Повторить" else "Обновить", color = c.accent) }
        },
        dismissButton = { if (loading == null) TextButton({ Updater.later(context) }) { Text("Позже", color = c.muted) } })
}
