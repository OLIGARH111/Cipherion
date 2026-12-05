package io.cipherion.app.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import io.cipherion.app.crypto.E2E
import io.cipherion.app.crypto.SealedFile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/** Файл, готовый к отправке: путь на телефоне, тип и имя. */
data class Outgoing(val file: File, val type: String, val name: String)

/**
 * Вложения так же, как в веб-версии:
 *  - фото сжимаются до 2160 px JPEG 0.86 (media-compress.js), к ним загружается превью 800 px JPEG 0.72;
 *  - в зашифрованных чатах файл шифруется AES-256-GCM с AAD «cipherion-file-v1» (sealed-media.js),
 *    а ключ, имя и тип едут внутри шифртекста сообщения.
 */
class Media(private val context: Context, private val api: Api) {
    private val dir = File(context.cacheDir, "media").apply { mkdirs() }
    private val outbox = File(context.filesDir, "outbox").apply { mkdirs() }
    private val locks = ConcurrentHashMap<String, Mutex>()

    // ---------- подготовка ----------

    /** Копирует выбранный файл к себе (выбранный Uri может перестать открываться), фото — сжимает. */
    suspend fun prepare(uri: Uri, asPhoto: Boolean): Outgoing = withContext(Dispatchers.IO) {
        val cr = context.contentResolver
        val type = cr.getType(uri) ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(uri.toString())) ?: "application/octet-stream"
        var name = "file"
        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0)?.let { n -> name = n } }
        val raw = File(outbox, "in-" + System.nanoTime())
        cr.openInputStream(uri)?.use { input -> raw.outputStream().use { input.copyTo(it) } } ?: error("Не удалось открыть файл")
        if (asPhoto && type.startsWith("image/") && type != "image/gif") {
            val out = File(outbox, "photo-" + System.nanoTime() + ".jpg")
            if (compress(raw, out, 2160, 86)) { raw.delete(); return@withContext Outgoing(out, "image/jpeg", name.substringBeforeLast('.') + ".jpg") }
        }
        Outgoing(raw, type, name)
    }

    fun fileFor(name: String) = File(outbox, name)

    private fun decodeScaled(src: File, side: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(src.path, bounds)
        if (bounds.outWidth <= 0) return null
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= side) sample *= 2
        var bmp = BitmapFactory.decodeFile(src.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
        val scale = minOf(1f, side.toFloat() / maxOf(bmp.width, bmp.height))
        val rotate = runCatching {
            when (ExifInterface(src.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90f; ExifInterface.ORIENTATION_ROTATE_180 -> 180f; ExifInterface.ORIENTATION_ROTATE_270 -> 270f; else -> 0f
            }
        }.getOrDefault(0f)
        if (scale < 1f || rotate != 0f) {
            val m = Matrix().apply { postScale(scale, scale); postRotate(rotate) }
            val next = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
            if (next != bmp) bmp.recycle()
            bmp = next
        }
        return bmp
    }

    /** Перекодирование в JPEG на белом фоне (как canvas на сайте): заодно стираются EXIF и геометки. */
    private fun compress(src: File, dst: File, side: Int, quality: Int): Boolean {
        val bmp = decodeScaled(src, side) ?: return false
        val flat = Bitmap.createBitmap(bmp.width, bmp.height, Bitmap.Config.ARGB_8888)
        android.graphics.Canvas(flat).apply { drawColor(android.graphics.Color.WHITE); drawBitmap(bmp, 0f, 0f, null) }
        bmp.recycle()
        dst.outputStream().use { flat.compress(Bitmap.CompressFormat.JPEG, quality, it) }
        flat.recycle()
        return dst.length() > 0
    }

    /** Превью 800 px для пузырей; null, если фото и так маленькое (PREVIEW_SKIP_BELOW). */
    private fun preview(src: File): ByteArray? {
        if (src.length() < 90 * 1024) return null
        val tmp = File(dir, "pv-" + System.nanoTime())
        return try { if (compress(src, tmp, 800, 72) && tmp.length() < src.length() * 0.7 && tmp.length() <= 280 * 1024) tmp.readBytes() else null } finally { tmp.delete() }
    }

    // ---------- шифрование ----------

    /** encryptFile() из sealed-media.js. */
    fun seal(out: Outgoing): Pair<File, FileMeta> {
        val r = SealedFile.encrypt(out.file.readBytes())
        val sealed = File(outbox, "sealed-" + System.nanoTime() + ".bin").apply { writeBytes(r.data) }
        return sealed to FileMeta(E2E.b64(r.key), E2E.b64(r.iv), out.name.take(200), out.type.take(100), out.file.length())
    }

    private fun open(data: ByteArray, meta: FileMeta): ByteArray = SealedFile.decrypt(data, E2E.unb64(meta.key), E2E.unb64(meta.iv))

    // ---------- загрузка на сервер ----------

    /** POST /api/media как upload() в ui.js; для фото следом загружается превью. */
    suspend fun upload(file: File, type: String, name: String, withPreview: Boolean): JSONObject = withContext(Dispatchers.IO) {
        val client = api.client.newBuilder().writeTimeout(60 + file.length() / 30_000, TimeUnit.SECONDS).readTimeout(120, TimeUnit.SECONDS).build()
        val req = Request.Builder().url(api.url("/media")).header("X-File-Name", java.net.URLEncoder.encode(name, "UTF-8").replace("+", "%20"))
            .post(file.asRequestBody(type.toMediaType())).build()
        val media = client.newCall(req).execute().use { res ->
            val text = res.body?.string().orEmpty()
            val o = runCatching { JSONObject(text) }.getOrNull()
            if (!res.isSuccessful) throw ApiException(res.code, o?.optString("error")?.ifBlank { null } ?: "Не удалось загрузить файл (${res.code})", null)
            o ?: error("Сервер не вернул файл")
        }
        if (withPreview && type.matches(Regex("image/(jpeg|png|webp)"))) preview(file)?.let { bytes ->
            runCatching {
                client.newCall(Request.Builder().url(api.url("/media/" + java.net.URLEncoder.encode(media.getString("id"), "UTF-8") + "/preview"))
                    .post(bytes.toRequestBody("image/jpeg".toMediaType())).build()).execute().close()
            }
        }
        media
    }

    // ---------- получение ----------

    /** Файл вложения на телефоне: скачивается один раз, зашифрованный — расшифровывается. */
    suspend fun local(m: Message): File = withContext(Dispatchers.IO) {
        m.localPath?.let { File(it) }?.takeIf { it.exists() }?.let { return@withContext it }
        val id = m.mediaId ?: error("Нет файла")
        val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(m.shownType) ?: m.shownName.substringAfterLast('.', "bin")
        val target = File(dir, sha(id) + "." + ext)
        if (target.exists() && target.length() > 0) return@withContext target
        locks.getOrPut(id) { Mutex() }.withLock {
            if (target.exists() && target.length() > 0) return@withLock target
            val bytes = api.client.newCall(Request.Builder().url(api.mediaUrl(id, preview = false)).build()).execute().use { res ->
                if (!res.isSuccessful) throw ApiException(res.code, "Файл недоступен", null)
                res.body!!.bytes()
            }
            val plain = if (m.sealedMedia) open(bytes, m.file ?: error("Нет ключа файла")) else bytes
            val tmp = File(dir, target.name + ".part"); tmp.writeBytes(plain); tmp.renameTo(target)
            target
        }
    }

    fun cached(m: Message): File? {
        m.localPath?.let { File(it) }?.takeIf { it.exists() }?.let { return it }
        val id = m.mediaId ?: return null
        val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(m.shownType) ?: m.shownName.substringAfterLast('.', "bin")
        return File(dir, sha(id) + "." + ext).takeIf { it.exists() && it.length() > 0 }
    }

    private fun sha(s: String) = java.security.MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }.take(32)

}
