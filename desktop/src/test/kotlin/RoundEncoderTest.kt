package io.cipherion.app

import io.cipherion.app.media.FfPlayer
import io.cipherion.app.media.RoundEncoder
import java.io.File
import kotlin.test.Test
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** Кружок из «камеры» 1280×720: MP4 H.264 480×480 нужной длины, который открывает наш же проигрыватель. */
class RoundEncoderTest {
    @Test fun recordsSquareMp4() {
        val f = File.createTempFile("roundtest", ".mp4")
        val e = RoundEncoder(f)
        e.start()
        val w = 1280; val h = 720
        val t0 = System.currentTimeMillis()
        var i = 0
        while (System.currentTimeMillis() - t0 < 2000) {
            val b = ByteArray(w * h * 4) { k -> if (k % 4 == 3) -1 else ((k / 4 % w + i * 8) % 256).toByte() }
            e.video(b, w, h); i++
            Thread.sleep(33)
        }
        val out = e.finish(cancel = false)
        assertNotNull(out)
        assertTrue(e.frames > 30, "frames ${e.frames}")
        val d = FfPlayer.durationOf(out)
        assertTrue(d in 1500..2600, "duration $d")
        val g = org.bytedeco.javacv.FFmpegFrameGrabber(out); g.start()
        assertTrue(g.imageWidth == 480 && g.imageHeight == 480 && g.videoCodecName.contains("264"), "${g.imageWidth}x${g.imageHeight} ${g.videoCodecName}")
        g.stop(); g.release(); out.delete()
    }
}

/** Голосовое: PCM 16 кГц → AAC в MP4 (audio/mp4, как с Android), длина сохраняется. */
class VoiceAacTest {
    @Test fun encodesAac() {
        val pcm = ByteArray(16000 * 2 * 3) { i -> if (i % 2 == 1) ((kotlin.math.sin(i / 2 * 2 * Math.PI * 440 / 16000) * 60).toInt()).toByte() else 0 }
        val f = File.createTempFile("voicetest", ".m4a")
        val m = io.cipherion.app.data.VoiceRecorder::class.java.getDeclaredMethod("writeAac", File::class.java, ByteArray::class.java)
        m.isAccessible = true
        m.invoke(io.cipherion.app.data.VoiceRecorder(android.content.Context(f.parentFile)), f, pcm)
        val d = FfPlayer.durationOf(f)
        assertTrue(d in 2700..3300, "duration $d")
        assertTrue(f.length() in 5_000..60_000, "size ${f.length()}")
        f.delete()
    }
}
