// Совместимость с Android API для общего с Android-версией кода. На компьютере за этими классами
// стоят обычные файлы, буфер обмена Windows и системный браузер.
package android.content

import android.net.Uri
import java.io.File
import java.io.InputStream
import java.io.OutputStream

open class Context(val dataDir: File) {
    companion object {
        const val MODE_PRIVATE = 0
        const val CLIPBOARD_SERVICE = "clipboard"
        const val NOTIFICATION_SERVICE = "notification"
    }
    val filesDir: File = File(dataDir, "files").apply { mkdirs() }
    val cacheDir: File = File(dataDir, "cache").apply { mkdirs() }
    val packageName = "io.cipherion.app"
    val applicationContext: Context get() = this
    val contentResolver = ContentResolver()
    private val prefs = HashMap<String, SharedPreferences>()

    @Synchronized fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
        prefs.getOrPut(name) { FilePreferences(File(File(dataDir, "prefs").apply { mkdirs() }, "$name.json")) }

    fun getSystemService(name: String): Any? = when (name) { CLIPBOARD_SERVICE -> ClipboardManager(); else -> null }
    fun <T> getSystemService(cls: Class<T>): T? = if (cls == ClipboardManager::class.java) cls.cast(ClipboardManager()) else null

    /** Открыть ссылку или файл системными средствами. */
    open fun startActivity(intent: Intent) {
        val uri = intent.data
        when {
            intent.action == Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)?.let { ClipboardManager().setPrimaryClip(ClipData.newPlainText("text", it)); android.widget.Toast.makeText(this, "Скопировано", 0).show() }
            // Системные настройки Android → соответствующий раздел «Параметров» Windows.
            intent.action == "android.settings.APP_NOTIFICATION_SETTINGS" -> desktopOpen(Uri.parse("ms-settings:notifications"))
            intent.action == "android.settings.LOCATION_SOURCE_SETTINGS" -> desktopOpen(Uri.parse("ms-settings:privacy-location"))
            intent.action?.startsWith("android.settings.") == true -> Unit
            uri != null -> desktopOpen(uri)
        }
    }
    fun getString(id: Int) = ""
}

fun desktopOpen(uri: Uri) {
    runCatching {
        val d = java.awt.Desktop.getDesktop()
        if (uri.scheme == "file") d.open(File(uri.path!!))
        else if (uri.scheme == "ms-settings") ProcessBuilder("cmd", "/c", "start", "", uri.toString()).start()
        else d.browse(java.net.URI(uri.toString()))
    }
}

class ContentResolver {
    fun openInputStream(uri: Uri): InputStream? = uri.file()?.takeIf { it.exists() }?.inputStream()
    fun openOutputStream(uri: Uri): OutputStream? = uri.file()?.outputStream()
    fun openOutputStream(uri: Uri, mode: String): OutputStream? = uri.file()?.let { java.io.FileOutputStream(it, mode.contains("a")) }
    fun getType(uri: Uri): String? = uri.file()?.let { guessMime(it.name) }
}

fun guessMime(name: String): String? = when (name.substringAfterLast('.', "").lowercase()) {
    "jpg", "jpeg" -> "image/jpeg"; "png" -> "image/png"; "gif" -> "image/gif"; "webp" -> "image/webp"; "bmp" -> "image/bmp"; "heic" -> "image/heic"
    "mp4", "m4v" -> "video/mp4"; "mov" -> "video/quicktime"; "webm" -> "video/webm"; "mkv" -> "video/x-matroska"
    "mp3" -> "audio/mpeg"; "m4a" -> "audio/mp4"; "ogg", "oga" -> "audio/ogg"; "opus" -> "audio/ogg"; "wav" -> "audio/wav"
    "pdf" -> "application/pdf"; "zip" -> "application/zip"; "txt" -> "text/plain"; "json" -> "application/json"; "svg" -> "image/svg+xml"
    "doc" -> "application/msword"; "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    "xls" -> "application/vnd.ms-excel"; "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    else -> null
}
