package io.cipherion.app.media

import java.io.File

/**
 * Кружок «по удержанию» кнопки: камера включается сразу, запись начинается с первого кадра
 * (а не с нажатия — иначе в начале был бы чёрный экран), отпускание — готовый файл.
 */
class RoundSession(private val target: File) {
    val cam = Webcam(0)
    @Volatile private var encoder: RoundEncoder? = null
    private val lock = Any()

    val elapsedMs: Long get() = encoder?.elapsedMs ?: 0
    val recording: Boolean get() = encoder != null

    fun start() {
        cam.onFrame = { b, w, h ->
            val e = encoder ?: synchronized(lock) { encoder ?: RoundEncoder(target).also { runCatching { it.start() }; encoder = it } }
            e.video(b, w, h)
        }
        Thread({ cam.start() }, "round-cam").apply { isDaemon = true; start() }
    }

    /** null — отменено, слишком коротко или камера так и не включилась. */
    fun finish(cancel: Boolean): File? {
        cam.onFrame = null
        val e = synchronized(lock) { encoder.also { encoder = null } }
        val f = e?.let { if (!cancel && it.elapsedMs < 700) it.finish(true) else it.finish(cancel) }
        cam.close()
        return f
    }
}
