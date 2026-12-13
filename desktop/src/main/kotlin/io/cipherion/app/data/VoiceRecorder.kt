package io.cipherion.app.data

import android.content.Context
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.RandomAccessFile
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import javax.sound.sampled.TargetDataLine
import kotlin.math.abs
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Запись голосового с микрофона компьютера: AAC в MP4 (audio/mp4, как на Android — его проигрывают сайт, iPhone и Android);
 * если кодировщик недоступен — WAV 16 кГц моно.
 * Волна — 48 полос по 22 уровня (буквы a–v), как waveformOf() в public/message-tools.js.
 */
class VoiceRecorder(private val context: Context) {
    var mime = "audio/mp4"; private set
    private var line: TargetDataLine? = null
    private var thread: Thread? = null
    private val levels = ArrayList<Int>()
    @Volatile private var level = 0
    private var pcm = ByteArrayOutputStream()
    var file: File? = null; private set
    var started = 0L; private set

    fun start() {
        val format = AudioFormat(16000f, 16, 1, true, false)
        val l = AudioSystem.getTargetDataLine(format)
        l.open(format); l.start()
        line = l; pcm = ByteArrayOutputStream(); levels.clear(); started = System.currentTimeMillis()
        file = File(File(context.filesDir, "outbox").apply { mkdirs() }, "voice-${System.currentTimeMillis()}.wav")
        thread = Thread {
            val buf = ByteArray(1600)
            while (line != null) {
                val n = runCatching { l.read(buf, 0, buf.size) }.getOrDefault(-1)
                if (n <= 0) break
                synchronized(this) { pcm.write(buf, 0, n) }
                var peak = 0; var i = 0
                while (i + 1 < n) { val s = (buf[i].toInt() and 0xff) or (buf[i + 1].toInt() shl 8); peak = maxOf(peak, abs(s.toShort().toInt())); i += 2 }
                level = peak
            }
        }.apply { isDaemon = true; start() }
    }

    /** Вызывается раз в ~60 мс, пока идёт запись; возвращает уровень 0..1 для индикатора. */
    fun sample(): Float { val a = level; levels += a; return (a / 20000f).coerceIn(0f, 1f) }

    /** Останавливает запись. null — слишком коротко или отменено. */
    fun stop(cancel: Boolean = false): Pair<File, String>? {
        val l = line ?: return null
        line = null
        runCatching { l.stop(); l.close() }
        thread?.join(500)
        val f = file ?: return null
        val data = synchronized(this) { pcm.toByteArray() }
        if (cancel || System.currentTimeMillis() - started < 350 || data.size < 3200) return null
        val m4a = File(f.parentFile, f.nameWithoutExtension + ".m4a")
        if (runCatching { writeAac(m4a, data) }.isSuccess && m4a.length() > 0) { mime = "audio/mp4"; f.delete(); return m4a to wave() }
        m4a.delete()
        writeWav(f, data); mime = "audio/wav"
        return f to wave()
    }

    private fun writeAac(f: File, data: ByteArray) {
        val r = org.bytedeco.javacv.FFmpegFrameRecorder(f, 0, 0, 1)
        r.format = "mp4"
        r.audioCodec = org.bytedeco.ffmpeg.global.avcodec.AV_CODEC_ID_AAC
        r.sampleRate = 16000
        r.audioChannels = 1
        r.audioBitrate = 48_000
        r.setOption("movflags", "+faststart")
        try {
            r.start()
            val chunk = 1600
            var i = 0
            while (i < data.size / 2) {
                val n = minOf(chunk, data.size / 2 - i)
                val sb = java.nio.ShortBuffer.allocate(n)
                for (k in 0 until n) { val o = (i + k) * 2; sb.put(((data[o].toInt() and 0xff) or (data[o + 1].toInt() shl 8)).toShort()) }
                sb.flip(); r.recordSamples(16000, 1, sb); i += n
            }
            r.stop()
        } finally { runCatching { r.release() } }
    }

    private fun writeWav(f: File, data: ByteArray) {
        RandomAccessFile(f, "rw").use { r ->
            r.setLength(0)
            fun le32(v: Int) = byteArrayOf(v.toByte(), (v shr 8).toByte(), (v shr 16).toByte(), (v shr 24).toByte())
            fun le16(v: Int) = byteArrayOf(v.toByte(), (v shr 8).toByte())
            r.write("RIFF".toByteArray()); r.write(le32(36 + data.size)); r.write("WAVE".toByteArray())
            r.write("fmt ".toByteArray()); r.write(le32(16)); r.write(le16(1)); r.write(le16(1)); r.write(le32(16000)); r.write(le32(32000)); r.write(le16(2)); r.write(le16(16))
            r.write("data".toByteArray()); r.write(le32(data.size)); r.write(data)
        }
    }

    private fun wave(): String {
        val bars = 48
        if (levels.isEmpty()) return "a".repeat(bars)
        val peaks = (0 until bars).map { i ->
            val from = i * levels.size / bars; val to = maxOf(from + 1, (i + 1) * levels.size / bars).coerceAtMost(levels.size)
            val slice = levels.subList(from.coerceAtMost(levels.size - 1), to)
            sqrt(slice.sumOf { it.toDouble() * it } / slice.size)
        }
        val max = maxOf(peaks.max(), 1e-4)
        return peaks.joinToString("") { p -> "abcdefghijklmnopqrstuv"[minOf(21, ((p / max).pow(.7) * 21).roundToInt())].toString() }
    }
}
