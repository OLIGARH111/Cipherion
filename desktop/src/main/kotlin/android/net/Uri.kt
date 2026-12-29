package android.net

import java.io.File
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder

/** Адрес файла или ссылки. Выбранные на компьютере файлы — это file:// адреса. */
class Uri private constructor(private val value: String) {
    companion object {
        val EMPTY = Uri("")
        fun parse(s: String) = Uri(s)
        fun fromFile(f: File) = Uri(f.toURI().toString())
        fun encode(s: String?): String = URLEncoder.encode(s ?: "", "UTF-8").replace("+", "%20")
        fun decode(s: String?): String = runCatching { URLDecoder.decode((s ?: "").replace("+", "%2B"), "UTF-8") }.getOrDefault(s ?: "")
    }
    private val uri: URI? by lazy { runCatching { URI(value) }.getOrNull() }
    val scheme: String? get() = uri?.scheme
    val host: String? get() = uri?.host
    val path: String? get() = if (scheme == "file") file()?.path else uri?.path
    val lastPathSegment: String? get() = (if (scheme == "file") file()?.name else uri?.path?.substringAfterLast('/'))?.ifEmpty { null }
    val fragment: String? get() = uri?.fragment
    val query: String? get() = uri?.query
    fun getQueryParameter(k: String): String? = query?.split('&')?.map { it.split('=', limit = 2) }?.firstOrNull { it[0] == k }?.getOrNull(1)
    fun file(): File? = if (scheme == "file") runCatching { File(URI(value)) }.getOrNull() else null
    override fun toString() = value
    override fun equals(other: Any?) = other is Uri && other.value == value
    override fun hashCode() = value.hashCode()
}

