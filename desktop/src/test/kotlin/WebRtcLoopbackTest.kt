import dev.onvoid.webrtc.*
import dev.onvoid.webrtc.media.audio.AudioOptions
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.test.Test
import kotlin.test.assertTrue

/** Два соединения в одном процессе: предложение, ответ, ICE — и аудиодорожка доходит до второго. */
class WebRtcLoopbackTest {
    @Test fun connects() {
        val f = runCatching { PeerConnectionFactory() }.getOrNull() ?: PeerConnectionFactory(dev.onvoid.webrtc.media.audio.AudioDeviceModule(dev.onvoid.webrtc.media.audio.AudioLayer.kDummyAudio))
        val connected = CountDownLatch(2)
        val gotTrack = CountDownLatch(1)
        lateinit var a: RTCPeerConnection; lateinit var b: RTCPeerConnection
        a = f.createPeerConnection(RTCConfiguration(), object : PeerConnectionObserver {
            override fun onIceCandidate(c: RTCIceCandidate) { b.addIceCandidate(c) }
            override fun onConnectionChange(s: RTCPeerConnectionState) { if (s == RTCPeerConnectionState.CONNECTED) connected.countDown() }
        })
        b = f.createPeerConnection(RTCConfiguration(), object : PeerConnectionObserver {
            override fun onIceCandidate(c: RTCIceCandidate) { a.addIceCandidate(c) }
            override fun onConnectionChange(s: RTCPeerConnectionState) { if (s == RTCPeerConnectionState.CONNECTED) connected.countDown() }
            override fun onTrack(t: RTCRtpTransceiver) { gotTrack.countDown() }
        })
        val track = f.createAudioTrack("a", f.createAudioSource(AudioOptions()))
        a.addTrack(track, listOf("s"))
        val done = CountDownLatch(1)
        fun fail(e: String?) { error(e ?: "fail") }
        a.createOffer(RTCOfferOptions(), object : CreateSessionDescriptionObserver {
            override fun onSuccess(offer: RTCSessionDescription) {
                a.setLocalDescription(offer, object : SetSessionDescriptionObserver { override fun onSuccess() {
                    b.setRemoteDescription(offer, object : SetSessionDescriptionObserver { override fun onSuccess() {
                        b.createAnswer(RTCAnswerOptions(), object : CreateSessionDescriptionObserver {
                            override fun onSuccess(ans: RTCSessionDescription) {
                                b.setLocalDescription(ans, object : SetSessionDescriptionObserver { override fun onSuccess() {
                                    a.setRemoteDescription(ans, object : SetSessionDescriptionObserver { override fun onSuccess() { done.countDown() }; override fun onFailure(e: String?) = fail(e) })
                                }; override fun onFailure(e: String?) = fail(e) })
                            }
                            override fun onFailure(e: String?) = fail(e)
                        })
                    }; override fun onFailure(e: String?) = fail(e) })
                }; override fun onFailure(e: String?) = fail(e) })
            }
            override fun onFailure(e: String?) = fail(e)
        })
        assertTrue(done.await(10, TimeUnit.SECONDS), "negotiation")
        assertTrue(gotTrack.await(10, TimeUnit.SECONDS), "track")
        assertTrue(connected.await(15, TimeUnit.SECONDS), "connected")
        a.close(); b.close(); f.dispose()
    }
}
