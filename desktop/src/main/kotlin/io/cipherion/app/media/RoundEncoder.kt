package io.cipherion.app.media

import org.bytedeco.ffmpeg.global.avcodec
import org.bytedeco.ffmpeg.global.avutil
import org.bytedeco.javacv.FFmpegFrameRecorder
import org.bytedeco.javacv.Frame
import java.io.File
import java.nio.ByteBuffer
import java.nio.ShortBuffer
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import javax.sound.sampled.TargetDataLine

/**
 * Запись кружка: квадрат из центра кадра веб-камеры, 480×480 H.264 + AAC в MP4 (как кружки с телефона),
 * звук — микрофон компьютера. Метки времени — по часам записи, поэтому звук и видео не расходятся.
 */
class RoundEncoder(private val target: File, private val mirror: Boolean = true) {
    private val size = 480
    private val rate = 48000
    private var recorder: FFmpegFrameRecorder? = null
    private var line: TargetDataLine? = null
    private var audio: Thread? = null
    private var started = 0L
    private val lock = Any()
    @Volatile private var running = false
    private var lastVideoTs = -1L
    var frames = 0; private set

    fun start() {
        target.parentFile?.mkdirs(); target.delete()
        // H.264 — как кружки с телефона; если кодировщика нет, MPEG-4 (его тоже проигрывают все клиенты).
        val r = runCatching { open(avcodec.AV_CODEC_ID_H264) }.getOrElse { target.delete(); open(avcodec.AV_CODEC_ID_MPEG4) }
        recorder = r
        started = System.nanoTime()
        running = true
        // Микрофон необязателен: без него кружок записывается без звука.
        runCatching {
            val fmt = AudioFormat(rate.toFloat(), 16, 1, true, false)
            val l = AudioSystem.getTargetDataLine(fmt); l.open(fmt, rate / 5 * 2); l.start(); line = l
            audio = Thread({
                val buf = ByteArray(rate / 50 * 2)
                while (running) {
                    val n = runCatching { l.read(buf, 0, buf.size) }.getOrDefault(-1)
                    if (n <= 0) break
                    val sb = ShortBuffer.allocate(n / 2)
                    for (i in 0 until n / 2) sb.put(((buf[2 * i].toInt() and 0xff) or (buf[2 * i + 1].toInt() shl 8)).toShort())
                    sb.flip()
                    synchronized(lock) { if (running) runCatching { recorder?.recordSamples(rate, 1, sb) } }
                }
            }, "round-audio").apply { isDaemon = true; start() }
        }
    }

    private fun open(codec: Int): FFmpegFrameRecorder {
        val r = FFmpegFrameRecorder(target, size, size, 1)
        r.format = "mp4"
        r.videoCodec = codec
        r.pixelFormat = avutil.AV_PIX_FMT_YUV420P
        r.frameRate = 30.0
        r.videoBitrate = 1_200_000
        if (codec == avcodec.AV_CODEC_ID_H264) { r.setVideoOption("preset", "veryfast"); r.setVideoOption("tune", "zerolatency") }
        r.audioCodec = avcodec.AV_CODEC_ID_AAC
        r.sampleRate = rate
        r.audioChannels = 1
        r.audioBitrate = 96_000
        r.setOption("movflags", "+faststart")
        r.start()
        return r
    }

    /** Кадр BGRA с камеры: вырезаем центральный квадрат (и отражаем, как в предпросмотре). */
    fun video(bgra: ByteArray, w: Int, h: Int) {
        if (!running) return
        val side = minOf(w, h); val ox = (w - side) / 2; val oy = (h - side) / 2
        val sq = ByteArray(side * side * 4)
        for (y in 0 until side) {
            val src = ((oy + y) * w + ox) * 4
            if (!mirror) System.arraycopy(bgra, src, sq, y * side * 4, side * 4)
            else for (x in 0 until side) System.arraycopy(bgra, src + x * 4, sq, (y * side + side - 1 - x) * 4, 4)
        }
        val frame = Frame(side, side, Frame.DEPTH_UBYTE, 4, side * 4)
        (frame.image[0] as ByteBuffer).put(sq).flip()
        val ts = (System.nanoTime() - started) / 1000
        synchronized(lock) {
            val r = recorder ?: return
            if (ts <= lastVideoTs) return
            lastVideoTs = ts
            runCatching { if (ts > r.timestamp) r.timestamp = ts; r.record(frame, avutil.AV_PIX_FMT_BGRA); frames++ }
        }
    }

    val elapsedMs: Long get() = if (started == 0L) 0 else (System.nanoTime() - started) / 1_000_000

    /** Останавливает запись; null — отменено или ничего не записалось. */
    fun finish(cancel: Boolean): File? {
        running = false
        runCatching { line?.stop(); line?.close() }
        audio?.join(500)
        synchronized(lock) {
            runCatching { recorder?.stop() }; runCatching { recorder?.release() }; recorder = null
        }
        if (cancel || frames < 5 || !target.exists() || target.length() == 0L) { target.delete(); return null }
        return target
    }
}
