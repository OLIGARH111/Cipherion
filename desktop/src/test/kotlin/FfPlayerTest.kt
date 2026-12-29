package io.cipherion.app

import io.cipherion.app.media.FfPlayer
import org.bytedeco.ffmpeg.global.avcodec
import org.bytedeco.ffmpeg.global.avutil
import org.bytedeco.javacv.FFmpegFrameRecorder
import org.bytedeco.javacv.Frame
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ShortBuffer

class FfPlayerTest {
    /** Тестовый ролик: 2 секунды, 160×160, 25 кадров/с, тон 440 Гц. */
    private fun make(name: String, format: String, video: Int, audio: Int, withVideo: Boolean = true): File {
        val f = File.createTempFile("fftest", name)
        val r = FFmpegFrameRecorder(f, if (withVideo) 160 else 0, if (withVideo) 160 else 0, 1)
        r.format = format
        if (withVideo) { r.videoCodec = video; r.frameRate = 25.0; r.pixelFormat = avutil.AV_PIX_FMT_YUV420P }
        r.audioCodec = audio; r.sampleRate = 48000; r.audioChannels = 1
        r.start()
        val rate = 48000
        for (i in 0 until 50) {
            if (withVideo) {
                val fr = Frame(160, 160, Frame.DEPTH_UBYTE, 3)
                val b = fr.image[0] as ByteBuffer
                for (p in 0 until b.capacity()) b.put(p, ((i * 5 + p) and 0xff).toByte())
                r.record(fr, avutil.AV_PIX_FMT_BGR24)
            }
            val n = rate / 25
            val s = ShortBuffer.allocate(n)
            for (k in 0 until n) s.put((Math.sin(2 * Math.PI * 440 * (i * n + k) / rate) * 8000).toInt().toShort())
            s.flip()
            r.recordSamples(rate, 1, s)
        }
        r.stop(); r.release()
        return f
    }

    @Test fun codecs() {
        listOf("libvpx" to avcodec.AV_CODEC_ID_VP8, "vp9" to avcodec.AV_CODEC_ID_VP9, "h264" to avcodec.AV_CODEC_ID_H264, "opus" to avcodec.AV_CODEC_ID_OPUS, "aac" to avcodec.AV_CODEC_ID_AAC)
            .forEach { (n, id) -> println("encoder $n: " + (avcodec.avcodec_find_encoder(id) != null)) }
    }

    private fun playThrough(f: File, expectVideo: Boolean) {
        val d = FfPlayer.durationOf(f)
        assertTrue("длительность $d", d in 1900..3100)
        if (expectVideo) assertTrue(FfPlayer.firstFrame(f) != null)
        val p = FfPlayer(f, muted = true)
        p.play()
        val t0 = System.currentTimeMillis()
        while (!p.ended && !p.failed && System.currentTimeMillis() - t0 < 6000) Thread.sleep(50)
        val took = System.currentTimeMillis() - t0
        println("${f.name}: ended=${p.ended} failed=${p.failed} frames=${p.frameNo} took=${took}ms ${p.width}x${p.height}")
        assertTrue(p.ended)
        assertTrue("плеер должен идти в реальном времени: $took", took in 1700..3600)
        if (expectVideo) assertTrue(p.frameNo > 30)
        p.release()
    }

    @Test fun webmVp8Opus() = playThrough(make(".webm", "webm", avcodec.AV_CODEC_ID_VP8, avcodec.AV_CODEC_ID_OPUS), true)
    @Test fun oggOpusVoice() = playThrough(make(".ogg", "ogg", 0, avcodec.AV_CODEC_ID_OPUS, withVideo = false), false)
    @Test fun mp4Aac() = playThrough(make(".mp4", "mp4", avcodec.AV_CODEC_ID_MPEG4, avcodec.AV_CODEC_ID_AAC), true)

    @Test fun pauseSeekSpeed() {
        val f = make(".webm", "webm", avcodec.AV_CODEC_ID_VP8, avcodec.AV_CODEC_ID_OPUS)
        val p = FfPlayer(f, muted = true)
        p.play(); Thread.sleep(600); p.pause()
        val at = p.positionMs; Thread.sleep(500)
        assertTrue("пауза держит позицию: $at -> ${p.positionMs}", p.positionMs - at < 120)
        p.seek(.5f); p.play(); Thread.sleep(300)
        val half = FfPlayer.durationOf(f) / 2
        assertTrue("перемотка: ${p.positionMs} при половине $half", p.positionMs in half..half + 600)
        p.release()
        assertEquals("atempo=1.500", FfPlayer.tempo(1.5f))
        assertEquals("atempo=2.0,atempo=1.500", FfPlayer.tempo(3f))
    }
}
