package io.cipherion.app.data

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import java.io.File
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Запись голосового: AAC в MP4 (audio/mp4 — сайт принимает и проигрывает его так же, как запись Safari).
 * Волна — 48 полос по 22 уровня (буквы a–v), как waveformOf() в public/message-tools.js.
 */
class VoiceRecorder(private val context: Context) {
    private var recorder: MediaRecorder? = null
    private val levels = ArrayList<Int>()
    var file: File? = null; private set
    var started = 0L; private set

    fun start() {
        val f = File(File(context.filesDir, "outbox").apply { mkdirs() }, "voice-${System.currentTimeMillis()}.m4a")
        val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()
        r.setAudioSource(MediaRecorder.AudioSource.MIC)
        r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
        r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
        r.setAudioChannels(1); r.setAudioSamplingRate(44100); r.setAudioEncodingBitRate(64_000)
        r.setOutputFile(f.path)
        r.prepare(); r.start()
        recorder = r; file = f; started = System.currentTimeMillis(); levels.clear()
    }

    /** Вызывается раз в ~60 мс, пока идёт запись; возвращает уровень 0..1 для индикатора. */
    fun sample(): Float {
        val a = runCatching { recorder?.maxAmplitude ?: 0 }.getOrDefault(0)
        levels += a
        return (a / 20000f).coerceIn(0f, 1f)
    }

    /** Останавливает запись. null — слишком коротко или отменено. */
    fun stop(cancel: Boolean = false): Pair<File, String>? {
        val r = recorder ?: return null
        recorder = null
        val ok = runCatching { r.stop() }.isSuccess
        r.release()
        val f = file ?: return null
        if (cancel || !ok || System.currentTimeMillis() - started < 350 || f.length() < 100) { f.delete(); return null }
        return f to wave()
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
