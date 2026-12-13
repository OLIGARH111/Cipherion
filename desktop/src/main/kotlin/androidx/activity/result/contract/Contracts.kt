package androidx.activity.result.contract

import android.net.Uri
import androidx.activity.result.PickVisualMediaRequest
import java.awt.FileDialog
import java.awt.Frame
import java.io.File
import javax.swing.SwingUtilities

abstract class ActivityResultContract<I, O> {
    /** Выполняет действие и возвращает результат (в потоке интерфейса). */
    abstract fun run(input: I, done: (O) -> Unit)
}

object FileDialogs {
    @Volatile var owner: Frame? = null
    fun pick(title: String, multiple: Boolean, filter: ((String) -> Boolean)? = null, done: (List<File>) -> Unit) {
        SwingUtilities.invokeLater {
            val d = FileDialog(owner, title, FileDialog.LOAD)
            d.isMultipleMode = multiple
            if (filter != null) d.setFilenameFilter { _, name -> filter(name) }
            d.isVisible = true
            done(d.files?.toList().orEmpty())
        }
    }
    fun save(title: String, name: String, done: (File?) -> Unit) {
        SwingUtilities.invokeLater {
            val d = FileDialog(owner, title, FileDialog.SAVE); d.file = name; d.isVisible = true
            done(d.file?.let { File(d.directory, it) })
        }
    }
}

private val imageExt = setOf("jpg", "jpeg", "png", "gif", "webp", "bmp", "heic")
private val videoExt = setOf("mp4", "mov", "m4v", "webm", "mkv", "avi")
private fun accepts(mime: String?): ((String) -> Boolean)? = when {
    mime == null || mime == "*/*" -> null
    mime.startsWith("image/") -> { n -> n.substringAfterLast('.').lowercase() in imageExt }
    mime.startsWith("video/") -> { n -> n.substringAfterLast('.').lowercase() in videoExt }
    else -> null
}
private fun visualFilter(r: PickVisualMediaRequest): ((String) -> Boolean)? = when (r.type) {
    ActivityResultContracts.PickVisualMedia.ImageOnly -> { n -> n.substringAfterLast('.').lowercase() in imageExt }
    ActivityResultContracts.PickVisualMedia.VideoOnly -> { n -> n.substringAfterLast('.').lowercase() in videoExt }
    else -> { n -> n.substringAfterLast('.').lowercase() in imageExt + videoExt }
}

object ActivityResultContracts {
    class GetContent : ActivityResultContract<String, Uri?>() {
        override fun run(input: String, done: (Uri?) -> Unit) = FileDialogs.pick("Выберите файл", false, accepts(input)) { done(it.firstOrNull()?.let(Uri::fromFile)) }
    }
    class GetMultipleContents : ActivityResultContract<String, List<Uri>>() {
        override fun run(input: String, done: (List<Uri>) -> Unit) = FileDialogs.pick("Выберите файлы", true, accepts(input)) { done(it.map(Uri::fromFile)) }
    }
    class OpenDocument : ActivityResultContract<Array<String>, Uri?>() {
        override fun run(input: Array<String>, done: (Uri?) -> Unit) = FileDialogs.pick("Выберите файл", false, accepts(input.singleOrNull())) { done(it.firstOrNull()?.let(Uri::fromFile)) }
    }
    class OpenMultipleDocuments : ActivityResultContract<Array<String>, List<Uri>>() {
        override fun run(input: Array<String>, done: (List<Uri>) -> Unit) = FileDialogs.pick("Выберите файлы", true, accepts(input.singleOrNull())) { done(it.map(Uri::fromFile)) }
    }
    class CreateDocument(val mime: String = "*/*") : ActivityResultContract<String, Uri?>() {
        override fun run(input: String, done: (Uri?) -> Unit) = FileDialogs.save("Сохранить", input) { done(it?.let(Uri::fromFile)) }
    }
    class PickVisualMedia : ActivityResultContract<PickVisualMediaRequest, Uri?>() {
        sealed interface VisualMediaType
        object ImageOnly : VisualMediaType
        object VideoOnly : VisualMediaType
        object ImageAndVideo : VisualMediaType
        override fun run(input: PickVisualMediaRequest, done: (Uri?) -> Unit) = FileDialogs.pick("Выберите фото или видео", false, visualFilter(input)) { done(it.firstOrNull()?.let(Uri::fromFile)) }
    }
    class PickMultipleVisualMedia(val max: Int = 10) : ActivityResultContract<PickVisualMediaRequest, List<Uri>>() {
        override fun run(input: PickVisualMediaRequest, done: (List<Uri>) -> Unit) = FileDialogs.pick("Выберите фото или видео", true, visualFilter(input)) { done(it.take(max).map(Uri::fromFile)) }
    }
    /** Камеры и разрешений на компьютере нет: съёмка не выполняется, разрешения считаются выданными. */
    class TakePicture : ActivityResultContract<Uri, Boolean>() { override fun run(input: Uri, done: (Boolean) -> Unit) = done(false) }
    class CaptureVideo : ActivityResultContract<Uri, Boolean>() { override fun run(input: Uri, done: (Boolean) -> Unit) = done(false) }
    class RequestPermission : ActivityResultContract<String, Boolean>() { override fun run(input: String, done: (Boolean) -> Unit) = done(true) }
    class RequestMultiplePermissions : ActivityResultContract<Array<String>, Map<String, Boolean>>() { override fun run(input: Array<String>, done: (Map<String, Boolean>) -> Unit) = done(input.associateWith { true }) }
    class StartActivityForResult : ActivityResultContract<android.content.Intent, Any?>() { override fun run(input: android.content.Intent, done: (Any?) -> Unit) = done(null) }
}
