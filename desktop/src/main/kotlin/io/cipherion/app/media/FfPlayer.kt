package io.cipherion.app.media

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asComposeImageBitmap
import org.bytedeco.ffmpeg.global.avutil
import org.bytedeco.javacv.FFmpegFrameFilter
import org.bytedeco.javacv.FFmpegFrameGrabber
import org.bytedeco.javacv.FFmpegLogCallback
import org.bytedeco.javacv.Frame
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.ImageInfo
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.ShortBuffer
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import javax.sound.sampled.FloatControl
import javax.sound.sampled.SourceDataLine
import kotlin.math.max
import kotlin.math.min

/**
 * Проигрыватель на FFmpeg: голосовые (ogg/opus, webm, m4a, wav), видео и кружки (mp4, webm).
 * Декодирует в своём потоке; звук идёт в javax.sound, кадры — в [frame] (Skia), ход — по звуку,
 * а без звука — по часам. Состояние наблюдаемо из Compose.
 *
 * [maxSide] ограничивает размер кадра: кружок не нужно декодировать в 1080p.
 */
class FfPlayer(private val file: File, private val maxSide: Int = 1280, muted: Boolean = false, var loop: Boolean = false) {
    var playing by mutableStateOf(false); private set
    var ended by mutableStateOf(false); private set
    var failed by mutableStateOf(false); private set
    var positionMs by mutableLongStateOf(0L); private set
    var durationMs by mutableLongStateOf(0L); private set
    var width by mutableIntStateOf(0); private set
    var height by mutableIntStateOf(0); private set
    /** Номер последнего кадра: меняется на каждом новом кадре, чтобы Compose перерисовал [frame]. */
    var frameNo by mutableIntStateOf(0); private set
    var frame: ImageBitmap? = null; private set
    var muted by mutableStateOf(muted)
    var volume by mutableFloatStateOf(1f)
    var speed by mutableFloatStateOf(1f)

    private val lock = Object()
    @Volatile private var wantPlay = false
    @Volatile private var seekTo = -1L
    @Volatile private var closed = false
    private var thread: Thread? = null
    private val bitmaps = arrayOfNulls<Bitmap>(2)
    private var flip = 0

    val progress: Float get() = if (durationMs > 0) (positionMs.toFloat() / durationMs).coerceIn(0f, 1f) else 0f

    fun play() {
        if (ended) { seekTo = 0; ended = false }
        wantPlay = true; playing = true
        if (thread == null) start()
        synchronized(lock) { lock.notifyAll() }
    }

    fun pause() { wantPlay = false; playing = false }
    fun toggle() = if (playing) pause() else play()

    fun seek(fraction: Float) {
        val d = durationMs
        if (d <= 0) return
        seekTo = (fraction.coerceIn(0f, 1f) * d).toLong() * 1000
        positionMs = seekTo / 1000
        ended = false
        if (thread == null) start()
        synchronized(lock) { lock.notifyAll() }
    }

    /** Подготовить первый кадр и длительность, не начиная воспроизведение. */
    fun prepare() { if (thread == null) start() }

    fun release() {
        closed = true; wantPlay = false; playing = false
        synchronized(lock) { lock.notifyAll() }
        thread?.interrupt()
    }

    private fun start() {
        thread = Thread({ runCatching { loop() }.onFailure { if (!closed) { failed = true; playing = false } } }, "ff-player").apply { isDaemon = true; start() }
    }

    private fun loop() {
        quiet()
        val g = FFmpegFrameGrabber(file)
        g.sampleFormat = avutil.AV_SAMPLE_FMT_S16
        g.pixelFormat = avutil.AV_PIX_FMT_RGBA
        try {
            g.start()
            val w0 = g.imageWidth; val h0 = g.imageHeight
            if (w0 > 0 && h0 > 0) {
                val k = min(1.0, maxSide.toDouble() / max(w0, h0))
                if (k < 1.0) { g.imageWidth = (w0 * k).toInt() and 1.inv(); g.imageHeight = (h0 * k).toInt() and 1.inv(); g.restart() }
            }
            durationMs = max(0L, g.lengthInTime / 1000)
            val channels = g.audioChannels
            val hasVideo = g.imageWidth > 0 && g.videoCodec != 0
            val rate = g.sampleRate
            var line: SourceDataLine? = null
            var filter: FFmpegFrameFilter? = null
            var filterSpeed = 1f
            // Часы: позиция звука = база + проиграно линией; без звука — база + прошло времени.
            var baseUs = 0L
            var wallStart = System.nanoTime()
            var written = 0L
            fun openLine() {
                if (channels <= 0 || rate <= 0 || line != null) return
                val fmt = AudioFormat(rate.toFloat(), 16, min(channels, 2), true, false)
                line = runCatching { AudioSystem.getSourceDataLine(fmt).apply { open(fmt, rate * min(channels, 2) * 2 / 5); start() } }.getOrNull()
                written = 0
            }
            fun clockUs(): Long {
                val l = line
                return if (l != null && !muted) baseUs + (l.longFramePosition * 1_000_000L / rate * speed).toLong()
                else baseUs + ((System.nanoTime() - wallStart) / 1000 * speed).toLong()
            }
            fun resetClock(us: Long) {
                baseUs = us; wallStart = System.nanoTime()
                line?.let { it.stop(); it.flush(); it.close() }; line = null
                filter?.let { runCatching { it.stop(); it.release() } }; filter = null
            }
            var firstShown = false
            while (!closed) {
                val s = seekTo
                if (s >= 0) { seekTo = -1; g.setTimestamp(s); resetClock(s); firstShown = false }
                if (!wantPlay) {
                    // Пауза: показываем первый кадр (обложку) и ждём.
                    if (!firstShown) { firstShown = true; grabFirstImage(g) ; continue }
                    line?.stop()
                    val paused = clockUs()
                    synchronized(lock) { while (!wantPlay && seekTo < 0 && !closed) lock.wait(250) }
                    if (closed) break
                    if (seekTo < 0) { resetClock(paused); }
                    continue
                }
                if (line == null && !muted) { openLine(); wallStart = System.nanoTime() }
                line?.let { if (!it.isRunning) it.start() }
                val f: Frame = g.grab() ?: run {
                    // Конец файла: досыграть звук, затем повтор или стоп.
                    line?.drain()
                    if (loop) { g.setTimestamp(0); resetClock(0); null }
                    else { wantPlay = false; playing = false; ended = true; positionMs = durationMs; seekTo = 0; firstShown = true; null }
                } ?: continue
                if (f.samples != null && f.samples.isNotEmpty()) {
                    val l = line
                    if (muted || l == null) {
                        // Без звука (выключен или нет устройства вывода) темп держат часы.
                        // Если есть видео, темп задают его кадры, а звук просто пропускается.
                        val ts = f.timestamp
                        if (!hasVideo) while (!closed && wantPlay && seekTo < 0) { val now = clockUs(); if (ts <= now) break; Thread.sleep(min(20L, (ts - now) / 1000 + 1)) }
                        if (!hasVideo) positionMs = min(durationMs.takeIf { it > 0 } ?: Long.MAX_VALUE, ts / 1000)
                        continue
                    }
                    var out: Frame? = f
                    if (speed != 1f) {
                        if (filter == null || filterSpeed != speed) {
                            filter?.let { runCatching { it.stop(); it.release() } }
                            filter = FFmpegFrameFilter(tempo(speed), min(channels, 2)).apply { sampleFormat = avutil.AV_SAMPLE_FMT_S16; sampleRate = rate; start() }
                            filterSpeed = speed
                            baseUs = clockUs(); l.flush(); line?.let { lineRestart(it) }
                        }
                        filter!!.push(f); out = filter!!.pull()
                    }
                    val o = out ?: continue
                    val bytes = pcm(o.samples[0] as ShortBuffer, volume)
                    l.write(bytes, 0, bytes.size)
                    positionMs = clockUs() / 1000
                } else if (f.image != null) {
                    val ts = f.timestamp
                    // Ждём своего времени; сильно опоздавший кадр пропускаем.
                    while (!closed && wantPlay && seekTo < 0) {
                        val now = clockUs()
                        if (ts <= now) break
                        Thread.sleep(min(20L, (ts - now) / 1000 + 1))
                    }
                    if (clockUs() - ts > 120_000 && firstShown) continue
                    show(f); firstShown = true
                    positionMs = min(durationMs.takeIf { it > 0 } ?: Long.MAX_VALUE, ts / 1000)
                }
            }
            line?.let { it.stop(); it.close() }
            filter?.let { runCatching { it.stop(); it.release() } }
        } finally {
            runCatching { g.stop(); g.release() }
        }
    }

    private fun lineRestart(l: SourceDataLine) { l.stop(); l.flush(); l.start() }

    private fun grabFirstImage(g: FFmpegFrameGrabber) {
        if (width > 0) return
        val f = runCatching { g.grabImage() }.getOrNull() ?: return
        show(f)
        g.setTimestamp(0)
    }

    private fun show(f: Frame) {
        val w = f.imageWidth; val h = f.imageHeight
        val buf = (f.image[0] as ByteBuffer)
        val stride = f.imageStride
        val idx = flip; flip = 1 - flip
        val info = ImageInfo(w, h, ColorType.RGBA_8888, ColorAlphaType.OPAQUE)
        val bmp = bitmaps[idx]?.takeIf { it.width == w && it.height == h } ?: Bitmap().also { it.allocPixels(info); bitmaps[idx]?.close(); bitmaps[idx] = it }
        val bytes = ByteArray(stride * h)
        buf.position(0); buf.get(bytes, 0, min(bytes.size, buf.remaining()))
        bmp.installPixels(info, bytes, stride)
        frame = bmp.asComposeImageBitmap()
        width = w; height = h
        frameNo++
    }

    private fun pcm(s: ShortBuffer, vol: Float): ByteArray {
        val n = s.remaining()
        val out = ByteBuffer.allocate(n * 2).order(ByteOrder.LITTLE_ENDIAN)
        val v = vol.coerceIn(0f, 1f)
        for (i in 0 until n) out.putShort((s.get(s.position() + i) * v).toInt().toShort())
        return out.array()
    }

    companion object {
        private var quietSet = false
        /** FFmpeg не должен сыпать в консоль. */
        fun quiet() { if (!quietSet) { quietSet = true; runCatching { avutil.av_log_set_level(avutil.AV_LOG_ERROR); FFmpegLogCallback.set() } } }

        /** atempo принимает 0.5…2; для 2× и выше — цепочка. */
        fun tempo(speed: Float): String {
            var s = speed; val parts = mutableListOf<String>()
            while (s > 2f) { parts += "atempo=2.0"; s /= 2f }
            while (s < .5f) { parts += "atempo=0.5"; s *= 2f }
            parts += "atempo=%.3f".format(java.util.Locale.ROOT, s)
            return parts.joinToString(",")
        }

        /** Длительность файла в мс (без проигрывания). */
        fun durationOf(file: File): Long = runCatching {
            quiet()
            val g = FFmpegFrameGrabber(file)
            try { g.start(); max(0L, g.lengthInTime / 1000) } finally { runCatching { g.stop(); g.release() } }
        }.getOrDefault(0L)

        /** Первый кадр видео как картинка (для обложек кружков и видео). */
        fun firstFrame(file: File, maxSide: Int = 480): ImageBitmap? = runCatching {
            quiet()
            val g = FFmpegFrameGrabber(file)
            g.pixelFormat = avutil.AV_PIX_FMT_RGBA
            try {
                g.start()
                val w0 = g.imageWidth; val h0 = g.imageHeight
                if (w0 > 0 && h0 > 0) { val k = min(1.0, maxSide.toDouble() / max(w0, h0)); if (k < 1.0) { g.imageWidth = (w0 * k).toInt() and 1.inv(); g.imageHeight = (h0 * k).toInt() and 1.inv(); g.restart() } }
                val f = g.grabImage() ?: return@runCatching null
                val info = ImageInfo(f.imageWidth, f.imageHeight, ColorType.RGBA_8888, ColorAlphaType.OPAQUE)
                val bytes = ByteArray(f.imageStride * f.imageHeight)
                (f.image[0] as ByteBuffer).get(bytes, 0, min(bytes.size, (f.image[0] as ByteBuffer).remaining()))
                Bitmap().apply { allocPixels(info); installPixels(info, bytes, f.imageStride) }.asComposeImageBitmap()
            } finally { runCatching { g.stop(); g.release() } }
        }.getOrNull()
    }
}

@Suppress("unused")
private fun SourceDataLine.gain(v: Float) = runCatching { (getControl(FloatControl.Type.MASTER_GAIN) as FloatControl).value = 20f * kotlin.math.log10(max(v, 0.0001f)) }
