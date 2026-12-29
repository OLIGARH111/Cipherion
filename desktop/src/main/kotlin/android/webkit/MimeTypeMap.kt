package android.webkit

class MimeTypeMap private constructor() {
    companion object {
        private val inst = MimeTypeMap()
        fun getSingleton() = inst
        fun getFileExtensionFromUrl(url: String?): String = url?.substringBefore('?')?.substringBefore('#')?.substringAfterLast('/')?.substringAfterLast('.', "")?.lowercase().orEmpty()
    }
    private val byExt = mapOf(
        "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "png" to "image/png", "gif" to "image/gif", "webp" to "image/webp", "bmp" to "image/bmp", "heic" to "image/heic", "svg" to "image/svg+xml",
        "mp4" to "video/mp4", "m4v" to "video/mp4", "mov" to "video/quicktime", "webm" to "video/webm", "mkv" to "video/x-matroska", "avi" to "video/x-msvideo",
        "mp3" to "audio/mpeg", "m4a" to "audio/mp4", "ogg" to "audio/ogg", "oga" to "audio/ogg", "opus" to "audio/ogg", "wav" to "audio/wav", "flac" to "audio/flac", "aac" to "audio/aac",
        "pdf" to "application/pdf", "zip" to "application/zip", "rar" to "application/vnd.rar", "7z" to "application/x-7z-compressed", "txt" to "text/plain", "json" to "application/json", "csv" to "text/csv",
        "doc" to "application/msword", "docx" to "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xls" to "application/vnd.ms-excel", "xlsx" to "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ppt" to "application/vnd.ms-powerpoint", "pptx" to "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "apk" to "application/vnd.android.package-archive", "exe" to "application/vnd.microsoft.portable-executable", "html" to "text/html"
    )
    private val byMime = mapOf("image/jpeg" to "jpg", "audio/mp4" to "m4a", "audio/ogg" to "ogg", "video/mp4" to "mp4", "audio/webm" to "webm", "audio/x-wav" to "wav")
    fun getMimeTypeFromExtension(ext: String?): String? = byExt[ext?.lowercase()]
    fun getExtensionFromMimeType(mime: String?): String? { val m = mime?.substringBefore(';')?.trim()?.lowercase() ?: return null; return byMime[m] ?: byExt.entries.firstOrNull { it.value == m }?.key }
    fun hasExtension(ext: String?) = ext?.lowercase() in byExt
}
