package io.cipherion.desktop

import java.io.File

/**
 * `Cipherion.exe --selftest=<файл>`: проверка, что встроенные FFmpeg (проигрыватель, кружки, голосовые)
 * и WebRTC (звонки) загружаются на этой машине. Пишет отчёт в файл и выходит, окно не открывает.
 */
object SelfTest {
    fun run(report: File): Boolean {
        val lines = mutableListOf<String>()
        fun check(name: String, block: () -> String) {
            val r = runCatching(block)
            lines += (if (r.isSuccess) "OK   " else "FAIL ") + name + ": " + (r.getOrNull() ?: r.exceptionOrNull().toString())
        }
        val tmp = File(System.getProperty("java.io.tmpdir"), "cipherion-selftest").apply { mkdirs() }
        check("ffmpeg кружок (H.264/AAC)") {
            val f = File(tmp, "round.mp4")
            val e = io.cipherion.app.media.RoundEncoder(f, mirror = false)
            e.start()
            val w = 640; val h = 360
            repeat(30) { i -> e.video(ByteArray(w * h * 4) { k -> (k + i).toByte() }, w, h); Thread.sleep(33) }
            val out = e.finish(cancel = false) ?: error("пустой файл")
            "${out.length()} байт, ${io.cipherion.app.media.FfPlayer.durationOf(out)} мс"
        }
        check("ffmpeg проигрыватель") {
            val f = File(tmp, "round.mp4")
            val frame = io.cipherion.app.media.FfPlayer.firstFrame(f) ?: error("нет кадра")
            "кадр ${frame.width}×${frame.height}"
        }
        check("webrtc звонки") {
            val f = runCatching { dev.onvoid.webrtc.PeerConnectionFactory() }.getOrElse {
                dev.onvoid.webrtc.PeerConnectionFactory(dev.onvoid.webrtc.media.audio.AudioDeviceModule(dev.onvoid.webrtc.media.audio.AudioLayer.kDummyAudio))
            }
            val pc = f.createPeerConnection(dev.onvoid.webrtc.RTCConfiguration(), object : dev.onvoid.webrtc.PeerConnectionObserver {
                override fun onIceCandidate(candidate: dev.onvoid.webrtc.RTCIceCandidate) {}
            })
            val cams = runCatching { dev.onvoid.webrtc.media.MediaDevices.getVideoCaptureDevices().size }.getOrDefault(-1)
            val mics = runCatching { dev.onvoid.webrtc.media.MediaDevices.getAudioCaptureDevices().size }.getOrDefault(-1)
            pc.close(); f.dispose()
            "камер: $cams, микрофонов: $mics"
        }
        report.writeText(lines.joinToString("\n") + "\n")
        return lines.all { it.startsWith("OK") }
    }
}
