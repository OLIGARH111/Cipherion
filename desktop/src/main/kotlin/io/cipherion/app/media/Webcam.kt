package io.cipherion.app.media

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asComposeImageBitmap
import dev.onvoid.webrtc.media.FourCC
import dev.onvoid.webrtc.media.MediaDevices
import dev.onvoid.webrtc.media.video.VideoBufferConverter
import dev.onvoid.webrtc.media.video.VideoCaptureCapability
import dev.onvoid.webrtc.media.video.VideoDeviceSource
import dev.onvoid.webrtc.media.video.VideoFrame
import dev.onvoid.webrtc.media.video.VideoTrack
import dev.onvoid.webrtc.media.video.VideoTrackSink
import io.cipherion.app.data.Calls
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.EncodedImageFormat
import org.jetbrains.skia.Image
import org.jetbrains.skia.ImageInfo
import java.io.File

/**
 * Веб-камера компьютера (через WebRTC, как в звонках): кадры BGRA для предпросмотра, снимка и записи кружка.
 * [onFrame] вызывается на потоке камеры с копией кадра — так кружок пишет каждый кадр, а не только показанные.
 */
class Webcam(private val index: Int = 0) : VideoTrackSink {
    var frameNo by mutableIntStateOf(0); private set
    var frame: ImageBitmap? = null; private set
    var failed by mutableStateOf<String?>(null); private set
    /** Первый кадр получен — наблюдаемое состояние для интерфейса (сам кадр обновляется без перерисовки всего экрана). */
    var ready by mutableStateOf(false); private set
    @Volatile var onFrame: ((ByteArray, Int, Int) -> Unit)? = null
    @Volatile private var closed = false
    private var source: VideoDeviceSource? = null
    private var track: VideoTrack? = null
    private val bitmaps = arrayOfNulls<Bitmap>(2)
    private var idx = 0
    @Volatile private var last: Triple<ByteArray, Int, Int>? = null

    val count: Int get() = if (System.getProperty("cipherion.fakecam") != null) 1 else runCatching { MediaDevices.getVideoCaptureDevices().size }.getOrDefault(0)

    fun start() {
        // Для проверок без камеры: -Dcipherion.fakecam=1 — синтетическая картинка 1280×720, 30 кадров/с.
        if (System.getProperty("cipherion.fakecam") != null) {
            Thread({
                var i = 0
                while (!closed) {
                    val w = 1280; val h = 720
                    val b = ByteArray(w * h * 4)
                    for (y in 0 until h) for (x in 0 until w) { val o = (y * w + x) * 4; b[o] = ((x + i * 4) % 256).toByte(); b[o + 1] = ((y + i * 2) % 256).toByte(); b[o + 2] = 160.toByte(); b[o + 3] = -1 }
                    deliver(b, w, h); i++; Thread.sleep(33)
                }
            }, "fakecam").apply { isDaemon = true; start() }
            return
        }
        runCatching {
            val devices = MediaDevices.getVideoCaptureDevices()
            val device = devices.getOrNull(index % devices.size.coerceAtLeast(1)) ?: error("Камера не найдена")
            val caps = runCatching { MediaDevices.getVideoCaptureCapabilities(device) }.getOrNull().orEmpty()
            val cap = caps.filter { it.height in 480..1080 && it.frameRate >= 24 }.minByOrNull { kotlin.math.abs(it.height - 720) }
                ?: caps.maxByOrNull { it.height } ?: VideoCaptureCapability(1280, 720, 30)
            val src = VideoDeviceSource()
            src.setVideoCaptureDevice(device)
            src.setVideoCaptureCapability(cap)
            src.start()
            source = src
            track = Calls.rtcFactory().createVideoTrack("cam", src).also { it.addSink(this) }
        }.onFailure { failed = it.message?.takeIf { m -> m.isNotBlank() && m.any { ch -> ch in 'а'..'я' } } ?: "Камера недоступна" }
    }

    override fun onVideoFrame(f: VideoFrame) {
        if (closed) return
        val w = f.buffer.width; val h = f.buffer.height
        if (w <= 0 || h <= 0) return
        val bytes = ByteArray(w * h * 4)
        runCatching { VideoBufferConverter.convertFromI420(f.buffer, bytes, FourCC.ARGB) }.onFailure { return }
        deliver(bytes, w, h)
    }

    private fun deliver(bytes: ByteArray, w: Int, h: Int) {
        if (closed) return
        last = Triple(bytes, w, h)
        onFrame?.invoke(bytes, w, h)
        val info = ImageInfo(w, h, ColorType.BGRA_8888, ColorAlphaType.OPAQUE)
        idx = 1 - idx
        val bmp = bitmaps[idx]?.takeIf { it.width == w && it.height == h } ?: Bitmap().also { it.allocPixels(info); bitmaps[idx]?.close(); bitmaps[idx] = it }
        bmp.installPixels(info, bytes, w * 4)
        frame = bmp.asComposeImageBitmap()
        java.awt.EventQueue.invokeLater { frameNo++; if (!ready) ready = true }
    }

    /** Снимок текущего кадра в JPEG; [mirror] — как видно в предпросмотре. */
    fun snapshot(target: File, mirror: Boolean): File? {
        val (bytes, w, h) = last ?: return null
        val out = if (!mirror) bytes else ByteArray(bytes.size).also { o ->
            for (y in 0 until h) for (x in 0 until w) System.arraycopy(bytes, (y * w + x) * 4, o, (y * w + (w - 1 - x)) * 4, 4)
        }
        val img = Image.makeRaster(ImageInfo(w, h, ColorType.BGRA_8888, ColorAlphaType.OPAQUE), out, w * 4)
        val data = img.encodeToData(EncodedImageFormat.JPEG, 90) ?: return null
        target.parentFile?.mkdirs(); target.writeBytes(data.bytes)
        return target
    }

    fun close() {
        closed = true; onFrame = null
        val t = track; val s = source; track = null; source = null
        Thread {
            runCatching { t?.removeSink(this) }; runCatching { s?.stop() }
            runCatching { t?.dispose() }; runCatching { s?.dispose() }
        }.apply { isDaemon = true; start() }
    }
}
