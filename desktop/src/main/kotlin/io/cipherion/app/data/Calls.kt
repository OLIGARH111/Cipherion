package io.cipherion.app.data

import dev.onvoid.webrtc.CreateSessionDescriptionObserver
import dev.onvoid.webrtc.PeerConnectionFactory
import dev.onvoid.webrtc.PeerConnectionObserver
import dev.onvoid.webrtc.RTCAnswerOptions
import dev.onvoid.webrtc.RTCBundlePolicy
import dev.onvoid.webrtc.RTCConfiguration
import dev.onvoid.webrtc.RTCIceCandidate
import dev.onvoid.webrtc.RTCIceServer
import dev.onvoid.webrtc.RTCIceTransportPolicy
import dev.onvoid.webrtc.RTCPeerConnection
import dev.onvoid.webrtc.RTCPeerConnectionState
import dev.onvoid.webrtc.RTCRtcpMuxPolicy
import dev.onvoid.webrtc.RTCRtpReceiver
import dev.onvoid.webrtc.RTCRtpTransceiver
import dev.onvoid.webrtc.RTCRtpTransceiverDirection
import dev.onvoid.webrtc.RTCSdpType
import dev.onvoid.webrtc.RTCSessionDescription
import dev.onvoid.webrtc.RTCSignalingState
import dev.onvoid.webrtc.SetSessionDescriptionObserver
import dev.onvoid.webrtc.media.MediaDevices
import dev.onvoid.webrtc.media.MediaStream
import dev.onvoid.webrtc.media.MediaStreamTrack
import dev.onvoid.webrtc.media.audio.AudioOptions
import dev.onvoid.webrtc.media.audio.AudioTrack
import dev.onvoid.webrtc.media.video.VideoCaptureCapability
import dev.onvoid.webrtc.media.video.VideoDesktopSource
import dev.onvoid.webrtc.media.video.VideoDeviceSource
import dev.onvoid.webrtc.media.video.VideoTrack
import dev.onvoid.webrtc.media.video.desktop.ScreenCapturer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONArray
import org.json.JSONObject
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Звонки на компьютере (WebRTC через webrtc-java), совместимые с веб-клиентом (public/calls.js, public/sfu-client.js)
 * и Android-версией — та же сигнализация:
 * - личные и небольшие групповые — напрямую («perfect negotiation»: первым предлагает «невежливая» сторона, у кого id меньше);
 * - групповые через сервер звонков (SFU) и голосовые комнаты — одно соединение с сервером, он делает все предложения.
 * Сигналы идут POST /api/call-action {action: signal} и приходят событием «signal» из /api/events.
 * Звук — системные микрофон и динамики; видео — веб-камера или экран.
 */
object Calls {
    enum class Phase { INCOMING, OUTGOING, ACTIVE }

    data class Remote(val user: String, val video: VideoTrack?, val camera: Boolean, val connected: Boolean)

    data class Ui(
        val id: String,
        val chat: String,
        val title: String,
        val video: Boolean,
        val phase: Phase,
        val room: Boolean,
        val status: String,
        val participants: List<String>,
        val remotes: Map<String, Remote> = emptyMap(),
        val mic: Boolean = true,
        val camera: Boolean = false,
        val screen: Boolean = false,
        val started: Long = 0,
        val localVideo: VideoTrack? = null,
        val listener: Boolean = false,
        val cameras: Int = 0,
    )

    data class HistoryItem(val id: String, val chat: String, val title: String, val kind: String, val outgoing: Boolean, val video: Boolean, val status: String, val created: Long)

    private val _ui = MutableStateFlow<Ui?>(null)
    val ui: StateFlow<Ui?> = _ui.asStateFlow()

    private lateinit var repo: Repository
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    @OptIn(ExperimentalCoroutinesApi::class)
    private val signaling = Dispatchers.IO.limitedParallelism(1)

    private var factory: PeerConnectionFactory? = null
    private var iceServers: List<RTCIceServer> = emptyList()
    private var call: JSONObject? = null
    private var me: String = ""
    private var audioTrack: AudioTrack? = null
    private var videoTrack: VideoTrack? = null
    private var cameraSource: VideoDeviceSource? = null
    private var cameraIndex = 0
    private var screenSource: VideoDesktopSource? = null
    private var screenTrack: VideoTrack? = null
    private val peers = mutableMapOf<String, Peer>()
    private var sfu: SfuLink? = null
    private var ping: Job? = null
    private var generation = 0
    var onIncoming: ((JSONObject) -> Unit)? = null
    var onEnded: ((String) -> Unit)? = null

    fun init(repository: Repository) { repo = repository }

    // ---------- события сервера ----------

    fun onCall(data: JSONObject) = scope.launch(signaling) {
        val id = data.optString("id")
        val state = data.optString("state")
        val cur = _ui.value
        if (data.optBoolean("room") && cur?.id != id && state != "ended") return@launch
        if (state in setOf("ended", "declined", "missed", "removed")) {
            if (cur?.id == id) { stop(); onEnded?.invoke(when (state) { "missed" -> "Пропущенный звонок"; "declined" -> "Звонок отклонён"; else -> "Звонок завершён" }) }
            return@launch
        }
        val participants = data.optJSONArray("participants").strings()
        val myId = repo.me?.id ?: ""
        if (state == "active" && cur?.phase == Phase.INCOMING && cur.id == id && myId in participants) { stop(); return@launch } // принят на другом устройстве
        if (state == "ringing" && data.optString("caller") != myId && cur == null) {
            call = data
            val chat = repo.chats.value.firstOrNull { it.id == data.optString("chat") }
            _ui.value = Ui(id, data.optString("chat"), chat?.title ?: data.optString("name"), data.optBoolean("video"), Phase.INCOMING, false, "Входящий звонок", participants)
            onIncoming?.invoke(data)
            return@launch
        }
        if (cur?.id == id && cur.phase != Phase.INCOMING) {
            call = data
            val joined = participants.filter { it != me }
            _ui.update { it?.copy(participants = participants, phase = if (joined.isNotEmpty() || it.room) Phase.ACTIVE else it.phase,
                started = if (it.started == 0L && joined.isNotEmpty()) System.currentTimeMillis() else it.started) }
            if (data.optBoolean("sfu")) {
                _ui.update { u -> u?.copy(remotes = u.remotes.filterKeys { it in participants }) }
                return@launch
            }
            for (remote in joined) peer(remote)
            for (gone in peers.keys.filter { it !in participants }) { peers.remove(gone)?.close(); _ui.update { u -> u?.copy(remotes = u.remotes - gone) } }
        }
    }

    fun onSignal(data: JSONObject) = scope.launch(signaling) {
        val cur = call ?: return@launch
        if (data.optString("call") != cur.optString("id")) return@launch
        val signal = data.optJSONObject("signal") ?: return@launch
        try {
            if (data.optString("from") == "sfu") {
                if (signal.optBoolean("reconnect")) connectSfu() else sfu?.handle(signal)
                return@launch
            }
            peer(data.optString("from")).handle(signal)
        } catch (e: Exception) { System.err.println("call signal: $e") }
    }

    fun reconnect() = scope.launch(signaling) {
        val active = runCatching { repo.api.arr("/calls/active") }.getOrNull() ?: return@launch
        val list = (0 until active.length()).map { active.getJSONObject(it) }
        val cur = _ui.value
        if (cur != null && cur.phase != Phase.INCOMING) {
            if (list.none { it.optString("id") == cur.id }) { stop(); return@launch }
            if (call?.optBoolean("sfu") == true) connectSfu() else peers.values.forEach { it.restart() }
        } else if (cur == null) list.firstOrNull { it.optString("state") == "ringing" }?.let { onCall(it) }
    }

    // ---------- действия ----------

    suspend fun start(chat: Chat, video: Boolean) {
        if (_ui.value != null) throw IllegalStateException("Сначала завершите текущий звонок")
        me = repo.me?.id ?: return
        val ticket = ++generation
        _ui.value = Ui("", chat.id, chat.title, video, Phase.OUTGOING, false, "Подготовка…", listOf(me), camera = video)
        try {
            media(video)
            loadIce()
            val r = repo.api.obj("/calls", "POST", JSONObject().put("chat", chat.id).put("video", video))
            if (ticket != generation) { runCatching { action(r.optString("id"), "leave") }; return }
            call = r
            _ui.update { it?.copy(id = r.optString("id"), status = if (chat.kind == "direct") "Звоним…" else "Ждём участников…", participants = r.optJSONArray("participants").strings()) }
            startPing()
            if (r.optBoolean("sfu")) connectSfu()
        } catch (e: Exception) { stop(); throw e }
    }

    suspend fun room(chat: Chat) {
        val cur = _ui.value
        if (cur?.room == true && cur.chat == chat.id) return
        if (cur != null) throw IllegalStateException("Сначала завершите текущий звонок")
        me = repo.me?.id ?: return
        val listener = chat.kind == "channel" && !chat.staff
        ++generation
        _ui.value = Ui("", chat.id, chat.title, false, Phase.ACTIVE, true, if (listener) "Подключение к трансляции…" else "Подключение к комнате…", listOf(me), listener = listener, mic = !listener)
        try {
            media(false)
            if (listener) audioTrack?.isEnabled = false
            loadIce()
            val r = repo.api.obj("/calls", "POST", JSONObject().put("chat", chat.id).put("room", true))
            call = r
            _ui.update { it?.copy(id = r.optString("id"), started = System.currentTimeMillis()) }
            action(r.optString("id"), "join")
            startPing()
            if (r.optBoolean("sfu")) connectSfu() else for (remote in r.optJSONArray("participants").strings()) if (remote != me) peer(remote)
        } catch (e: Exception) { stop(); throw e }
    }

    suspend fun accept() {
        val data = call ?: return
        val cur = _ui.value ?: return
        if (cur.phase != Phase.INCOMING) return
        me = repo.me?.id ?: return
        val ticket = ++generation
        _ui.update { it?.copy(phase = Phase.ACTIVE, status = "Соединение…", camera = data.optBoolean("video"), started = System.currentTimeMillis()) }
        try {
            media(data.optBoolean("video"))
            loadIce()
            if (ticket != generation) return
            action(data.optString("id"), "join")
            startPing()
            if (data.optBoolean("sfu")) connectSfu()
            else for (remote in data.optJSONArray("participants").strings()) if (remote != me) peer(remote)
        } catch (e: Exception) { stop(); throw e }
    }

    suspend fun join(data: JSONObject) {
        if (_ui.value != null) throw IllegalStateException("Сначала завершите текущий звонок")
        val chat = repo.chats.value.firstOrNull { it.id == data.optString("chat") }
        if (data.optBoolean("room")) { room(chat ?: throw IllegalStateException("Чат недоступен")); return }
        call = data
        _ui.value = Ui(data.optString("id"), data.optString("chat"), chat?.title ?: data.optString("name"), data.optBoolean("video"), Phase.INCOMING, false, "", data.optJSONArray("participants").strings())
        accept()
    }

    suspend fun history(): List<HistoryItem> {
        val me = repo.me?.id
        val a = repo.api.arr("/calls")
        return (0 until a.length()).map { a.getJSONObject(it) }.map {
            HistoryItem(it.optString("id"), it.optString("chat_id"), it.optString("title"), it.optString("kind"), it.optString("user_id") == me,
                it.optInt("video") == 1 || it.optBoolean("video"), it.optString("status"), it.optLong("created"))
        }
    }

    suspend fun active(): List<JSONObject> = repo.api.arr("/calls/active").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }

    suspend fun reject() {
        val id = _ui.value?.id ?: return
        runCatching { action(id, "reject") }
        stop()
    }

    suspend fun hangup() {
        val id = _ui.value?.id
        stop()
        if (!id.isNullOrEmpty()) runCatching { action(id, "leave") }
    }

    fun toggleMic() {
        val on = !(_ui.value?.mic ?: true)
        audioTrack?.isEnabled = on
        _ui.update { it?.copy(mic = on) }
    }

    /** Камера: выключить/включить; если её не было — добавить (как #toggle-camera на сайте). */
    fun toggleCamera() = scope.launch(signaling) {
        val track = videoTrack
        if (track != null) {
            val on = !track.isEnabled; track.isEnabled = on
            _ui.update { it?.copy(camera = on) }
        } else {
            val added = createVideo() ?: run { _ui.update { it?.copy(status = "Камера не найдена") }; return@launch }
            if (screenTrack == null) useOutgoingVideo(added)
            _ui.update { it?.copy(camera = true, localVideo = if (screenTrack == null) added else it.localVideo) }
        }
        val on = videoTrack?.isEnabled == true
        for (p in peers.values) if (p.attached) p.send(JSONObject().put("camera", on || screenTrack != null))
    }

    /** Следующая камера, если их несколько. */
    fun switchCamera() = scope.launch(signaling) {
        val devices = runCatching { MediaDevices.getVideoCaptureDevices() }.getOrNull().orEmpty()
        if (devices.size < 2) return@launch
        cameraIndex = (cameraIndex + 1) % devices.size
        val src = cameraSource ?: return@launch
        runCatching { src.stop(); src.setVideoCaptureDevice(devices[cameraIndex]); src.start() }
    }

    // ---------- демонстрация экрана ----------

    /** Показать весь основной экран вместо камеры (как getDisplayMedia на сайте). */
    fun startScreenShare() = scope.launch(signaling) {
        if (screenSource != null || _ui.value == null) return@launch
        val track = runCatching {
            val screens = ScreenCapturer().let { cap -> try { cap.desktopSources } finally { runCatching { cap.dispose() } } }
            val screen = screens.firstOrNull() ?: error("нет экрана")
            val src = VideoDesktopSource()
            src.setSourceId(screen.id, false)
            src.setFrameRate(15)
            src.setMaxFrameSize(1920, 1080)
            src.start()
            screenSource = src
            factory().createVideoTrack("screen0", src)
        }.getOrElse { _ui.update { it?.copy(status = "Демонстрация экрана недоступна") }; return@launch }
        screenTrack = track
        useOutgoingVideo(track)
        _ui.update { it?.copy(screen = true, localVideo = track) }
    }

    fun stopScreenShare() = scope.launch(signaling) {
        val src = screenSource ?: return@launch
        screenSource = null
        val camera = videoTrack
        useOutgoingVideo(camera)
        val track = screenTrack; screenTrack = null
        _ui.update { it?.copy(screen = false, localVideo = camera, camera = camera?.isEnabled == true) }
        runCatching { src.stop() }; runCatching { track?.dispose() }; runCatching { src.dispose() }
    }

    /** Отдать в звонок видео: экран, камеру или ничего — у всех собеседников и на сервере звонков. */
    private fun useOutgoingVideo(track: VideoTrack?) {
        for (p in peers.values) if (p.attached) {
            val sender = p.pc.senders.firstOrNull { it.track?.kind == "video" }
            if (sender != null) sender.replaceTrack(track) else if (track != null) p.pc.addTrack(track, listOf("local"))
            p.send(JSONObject().put("camera", track != null && track.isEnabled))
        }
        track?.let { sfu?.setTrack("video", it) }
    }

    // ---------- медиа ----------

    /** Системные микрофон и динамики; если звуковых устройств нет — «тихий» модуль, чтобы звонок всё равно соединился (видео, экран). */
    /** Общая фабрика WebRTC: веб-камера для фото и кружков берёт кадры через неё же. */
    internal fun rtcFactory(): PeerConnectionFactory = factory()

    private var noAudioDevice = false
    private var silence: Thread? = null
    private fun factory(): PeerConnectionFactory = factory ?: (runCatching { PeerConnectionFactory() }.getOrNull()
        ?: PeerConnectionFactory(dev.onvoid.webrtc.media.audio.AudioDeviceModule(dev.onvoid.webrtc.media.audio.AudioLayer.kDummyAudio)).also { noAudioDevice = true }).also { factory = it }

    /**
     * Без микрофона шлём тишину: сайт и Android следят за входящим звуком и иначе
     * переподключали бы звонок каждые несколько секунд («Нет звука от собеседника»).
     */
    private fun silentTrack(f: PeerConnectionFactory): AudioTrack {
        val src = dev.onvoid.webrtc.media.audio.CustomAudioSource()
        val chunk = ByteArray(480 * 2)
        silence?.interrupt()
        silence = Thread({
            var next = System.nanoTime()
            try { while (true) { runCatching { src.pushAudio(chunk, 16, 48000, 1, 480) }; next += 10_000_000L; val wait = next - System.nanoTime(); if (wait > 0) Thread.sleep(wait / 1_000_000, (wait % 1_000_000).toInt()) } }
            catch (_: InterruptedException) {}
        }, "call-silence").apply { isDaemon = true; start() }
        return f.createAudioTrack("audio0", src)
    }

    private fun media(video: Boolean) {
        val f = factory()
        val options = AudioOptions().apply { echoCancellation = true; noiseSuppression = true; autoGainControl = true; highpassFilter = true }
        audioTrack = (if (noAudioDevice) silentTrack(f) else f.createAudioTrack("audio0", f.createAudioSource(options))).apply { isEnabled = true }
        val cams = runCatching { MediaDevices.getVideoCaptureDevices().size }.getOrDefault(0)
        _ui.update { it?.copy(cameras = cams) }
        if (video) createVideo()?.let { v -> _ui.update { it?.copy(localVideo = v, camera = true) } } ?: _ui.update { it?.copy(camera = false) }
    }

    /** Веб-камера 960×540, как ideal-ограничения на сайте. */
    private fun createVideo(): VideoTrack? {
        val devices = runCatching { MediaDevices.getVideoCaptureDevices() }.getOrNull().orEmpty()
        val device = devices.getOrNull(cameraIndex) ?: devices.firstOrNull() ?: return null
        return runCatching {
            val caps = runCatching { MediaDevices.getVideoCaptureCapabilities(device) }.getOrNull().orEmpty()
            val cap = caps.filter { it.height in 360..720 && it.frameRate >= 24 }.minByOrNull { kotlin.math.abs(it.height - 540) }
                ?: caps.minByOrNull { kotlin.math.abs(it.height - 540) } ?: VideoCaptureCapability(960, 540, 30)
            val src = VideoDeviceSource()
            src.setVideoCaptureDevice(device)
            src.setVideoCaptureCapability(cap)
            src.start()
            cameraSource = src
            factory().createVideoTrack("video0", src).also { videoTrack = it }
        }.getOrNull()
    }

    private suspend fun loadIce() {
        val cfg = repo.api.obj("/rtc-config")
        val list = cfg.optJSONArray("iceServers") ?: JSONArray()
        iceServers = (0 until list.length()).mapNotNull { list.optJSONObject(it) }.map { s ->
            RTCIceServer().apply {
                urls = when (val u = s.opt("urls")) { is JSONArray -> u.strings(); is String -> listOf(u); else -> emptyList() }
                s.optString("username").takeIf { it.isNotEmpty() }?.let { username = it }
                s.optString("credential").takeIf { it.isNotEmpty() }?.let { password = it }
            }
        }
    }

    private fun rtcConfig(relayOnly: Boolean) = RTCConfiguration().apply {
        iceServers.addAll(this@Calls.iceServers)
        bundlePolicy = RTCBundlePolicy.MAX_BUNDLE
        rtcpMuxPolicy = RTCRtcpMuxPolicy.REQUIRE
        iceTransportPolicy = if (relayOnly) RTCIceTransportPolicy.RELAY else RTCIceTransportPolicy.ALL
    }

    private suspend fun action(id: String, name: String, extra: JSONObject? = null) {
        val body = (extra ?: JSONObject()).put("id", id).put("action", name)
        repo.api.call("/call-action", "POST", body)
    }

    private fun startPing() {
        ping?.cancel()
        val c = call ?: return
        if (!c.optBoolean("room") && !c.optBoolean("sfu")) return
        ping = scope.launch { while (isActive) { delay(15_000); _ui.value?.id?.takeIf { it.isNotEmpty() }?.let { runCatching { action(it, "ping") } } } }
    }

    private fun status(text: String) = _ui.update { it?.copy(status = text) }

    private fun setRemote(user: String, change: (Remote) -> Remote) = _ui.update { u ->
        u?.copy(remotes = u.remotes + (user to change(u.remotes[user] ?: Remote(user, null, false, false))))
    }

    fun stop() {
        generation++
        ping?.cancel(); ping = null
        val links = peers.values.toList(); peers.clear()
        val link = sfu; sfu = null
        val cam = cameraSource; cameraSource = null
        val scr = screenSource; screenSource = null
        val st = screenTrack; screenTrack = null
        val at = audioTrack; audioTrack = null
        silence?.interrupt(); silence = null
        val vt = videoTrack; videoTrack = null
        call = null
        _ui.value = null
        scope.launch(signaling) {
            links.forEach { runCatching { it.close() } }
            runCatching { link?.close() }
            runCatching { cam?.stop() }; runCatching { scr?.stop() }
            runCatching { vt?.dispose() }; runCatching { st?.dispose() }; runCatching { at?.dispose() }
            runCatching { cam?.dispose() }; runCatching { scr?.dispose() }
        }
    }

    // ---------- обёртки над колбэками WebRTC ----------

    private suspend fun setDesc(block: (SetSessionDescriptionObserver) -> Unit) = suspendCancellableCoroutine { cont ->
        block(object : SetSessionDescriptionObserver {
            override fun onSuccess() { if (cont.isActive) cont.resume(Unit) }
            override fun onFailure(error: String?) { if (cont.isActive) cont.resumeWithException(IllegalStateException(error)) }
        })
    }

    private suspend fun createAnswer(pc: RTCPeerConnection): RTCSessionDescription = suspendCancellableCoroutine { cont ->
        pc.createAnswer(RTCAnswerOptions(), object : CreateSessionDescriptionObserver {
            override fun onSuccess(description: RTCSessionDescription) { if (cont.isActive) cont.resume(description) }
            override fun onFailure(error: String?) { if (cont.isActive) cont.resumeWithException(IllegalStateException(error)) }
        })
    }

    private fun typeName(t: RTCSdpType) = when (t) { RTCSdpType.OFFER -> "offer"; RTCSdpType.ANSWER -> "answer"; RTCSdpType.PR_ANSWER -> "pranswer"; RTCSdpType.ROLLBACK -> "rollback" }
    private fun typeOf(s: String) = when (s) { "offer" -> RTCSdpType.OFFER; "answer" -> RTCSdpType.ANSWER; "pranswer" -> RTCSdpType.PR_ANSWER; else -> RTCSdpType.ROLLBACK }
    private fun description(d: RTCSessionDescription) = JSONObject().put("type", typeName(d.sdpType)).put("sdp", d.sdp)
    private fun candidate(c: RTCIceCandidate) = JSONObject().put("candidate", c.sdp).put("sdpMid", c.sdpMid).put("sdpMLineIndex", c.sdpMLineIndex)
    private fun parseCandidate(o: JSONObject) = RTCIceCandidate(o.optString("sdpMid"), o.optInt("sdpMLineIndex"), o.optString("candidate"))
    private fun parseDescription(o: JSONObject) = RTCSessionDescription(typeOf(o.optString("type")), o.optString("sdp"))

    // ---------- соединение с участником ----------

    private fun peer(remote: String): Peer = peers[remote] ?: Peer(remote).also { peers[remote] = it; it.begin() }

    private class Peer(val remote: String) : PeerConnectionObserver {
        val polite = me > remote
        val pc: RTCPeerConnection = factory().createPeerConnection(rtcConfig(call?.optBoolean("relayOnly") == true), this)
        var attached = false
        private var makingOffer = false
        private var ignoreOffer = false
        private var answerPending = false
        private val pending = mutableListOf<RTCIceCandidate>()
        private var restarts = 0
        private var attachTimer: Job? = null
        private var failTimer: Job? = null
        private var expireTimer: Job? = null

        /** Собеседник пропал (закрыл вкладку, потерял сеть) — через 30 с без связи звонок завершается, как expire() на сайте. */
        private fun armExpire() {
            if (expireTimer?.isActive == true) return
            expireTimer = scope.launch(signaling) {
                delay(30_000)
                if (pc.connectionState == RTCPeerConnectionState.CONNECTED || peers[remote] !== this@Peer) return@launch
                // Отдельной задачей: close() ниже отменяет и этот таймер, а «leave» должен дойти до сервера.
                scope.launch(signaling) {
                    peers.remove(remote)?.close(); _ui.update { u -> u?.copy(remotes = u.remotes - remote) }
                    if (peers.isEmpty() && _ui.value?.room != true) { onEnded?.invoke("Соединение потеряно"); hangup() }
                }
            }
        }

        fun begin() {
            setRemote(remote) { it }
            if (!polite) scope.launch(signaling) { attach() }
            else attachTimer = scope.launch(signaling) { delay(6000); if (!attached && pc.remoteDescription == null) attach() }
        }

        fun attach() {
            if (attached) return
            attached = true; attachTimer?.cancel()
            audioTrack?.let { pc.addTrack(it, listOf("local")) }
            (screenTrack ?: videoTrack)?.let { pc.addTrack(it, listOf("local")) }
            send(JSONObject().put("camera", videoTrack?.isEnabled == true || screenTrack != null))
        }

        fun send(signal: JSONObject) {
            val id = _ui.value?.id ?: return
            scope.launch(Dispatchers.IO) { runCatching { action(id, "signal", JSONObject().put("target", remote).put("signal", signal)) }.onFailure { status("Сигнальная связь прервана. Переподключение…") } }
        }

        fun restart() {
            if (restarts++ >= 3) return
            if (!polite) pc.restartIce() else send(JSONObject().put("restart", true))
        }

        suspend fun handle(signal: JSONObject) {
            if (signal.has("camera")) { setRemote(remote) { it.copy(camera = signal.optBoolean("camera")) }; return }
            if (signal.optBoolean("restart")) { if (!polite) pc.restartIce(); return }
            signal.optJSONObject("description")?.let { d ->
                val desc = parseDescription(d)
                val ready = !makingOffer && (pc.signalingState == RTCSignalingState.STABLE || answerPending)
                val collision = desc.sdpType == RTCSdpType.OFFER && !ready
                ignoreOffer = !polite && collision
                if (ignoreOffer) return
                if (collision) setDesc { pc.setLocalDescription(RTCSessionDescription(RTCSdpType.ROLLBACK, ""), it) }
                answerPending = desc.sdpType == RTCSdpType.ANSWER
                try { setDesc { pc.setRemoteDescription(desc, it) } } finally { answerPending = false }
                if (desc.sdpType == RTCSdpType.OFFER && !attached) attach()
                pending.forEach { pc.addIceCandidate(it) }; pending.clear()
                if (desc.sdpType == RTCSdpType.OFFER) {
                    val answer = createAnswer(pc)
                    setDesc { pc.setLocalDescription(answer, it) }
                    send(JSONObject().put("description", description(pc.localDescription ?: answer)))
                }
                return
            }
            signal.optJSONObject("candidate")?.let { c ->
                if (ignoreOffer || c.optString("candidate").isEmpty()) return
                val ice = parseCandidate(c)
                if (pc.remoteDescription != null) pc.addIceCandidate(ice) else pending += ice
            }
        }

        fun close() { attachTimer?.cancel(); failTimer?.cancel(); expireTimer?.cancel(); runCatching { pc.close() } }

        override fun onRenegotiationNeeded() {
            scope.launch(signaling) {
                try {
                    makingOffer = true
                    setDesc { pc.setLocalDescription(it) }
                    pc.localDescription?.let { send(JSONObject().put("description", description(it))) }
                } catch (e: Exception) { System.err.println("call offer: $e") } finally { makingOffer = false }
            }
        }
        override fun onIceCandidate(candidate: RTCIceCandidate) { send(JSONObject().put("candidate", candidate(candidate))) }
        override fun onTrack(transceiver: RTCRtpTransceiver) {
            val track = transceiver.receiver.track
            if (track is VideoTrack) setRemote(remote) { it.copy(video = track) }
        }
        override fun onConnectionChange(state: RTCPeerConnectionState) {
            when (state) {
                RTCPeerConnectionState.CONNECTED -> {
                    failTimer?.cancel(); expireTimer?.cancel(); restarts = 0
                    setRemote(remote) { it.copy(connected = true) }
                    status("Подключено")
                    _ui.update { it?.copy(phase = Phase.ACTIVE, started = if (it.started == 0L) System.currentTimeMillis() else it.started) }
                }
                RTCPeerConnectionState.FAILED -> { status("Восстанавливаем соединение…"); restart(); armExpire() }
                RTCPeerConnectionState.DISCONNECTED -> {
                    status("Восстанавливаем соединение…"); armExpire()
                    failTimer?.cancel(); failTimer = scope.launch { delay(4000); if (pc.connectionState != RTCPeerConnectionState.CONNECTED) restart() }
                }
                else -> {}
            }
        }
    }

    // ---------- сервер звонков (SFU), public/sfu-client.js ----------

    private fun connectSfu() {
        sfu?.close()
        _ui.update { it?.copy(remotes = emptyMap()) }
        val link = SfuLink(call?.optBoolean("relayOnly") == true)
        sfu = link
        link.send(JSONObject().put("join", true))
    }

    private class SfuLink(relayOnly: Boolean) : PeerConnectionObserver {
        val pc: RTCPeerConnection = factory().createPeerConnection(rtcConfig(relayOnly), this)
        private var own: Pair<RTCRtpTransceiver?, RTCRtpTransceiver?>? = null
        private val pending = mutableListOf<RTCIceCandidate>()
        private var closed = false

        fun send(signal: JSONObject) {
            val id = _ui.value?.id ?: return
            scope.launch(Dispatchers.IO) { runCatching { action(id, "signal", JSONObject().put("target", "sfu").put("signal", signal)) } }
        }

        suspend fun handle(signal: JSONObject) {
            if (closed) return
            signal.optJSONObject("description")?.takeIf { it.optString("type") == "offer" }?.let { d ->
                setDesc { pc.setRemoteDescription(parseDescription(d), it) }
                if (own == null) attachOwn()
                val answer = createAnswer(pc)
                setDesc { pc.setLocalDescription(answer, it) }
                send(JSONObject().put("description", description(pc.localDescription ?: answer)))
                pending.forEach { pc.addIceCandidate(it) }; pending.clear()
                return
            }
            signal.optJSONObject("candidate")?.let { c ->
                val ice = parseCandidate(c)
                if (pc.remoteDescription != null) pc.addIceCandidate(ice) else pending += ice
            }
        }

        /** Первые аудио- и видеосекции предложения сервера — наши, на отправку. */
        private fun attachOwn() {
            val list = pc.transceivers.toList()
            val a = list.firstOrNull { it.receiver.track?.kind == MediaStreamTrack.AUDIO_TRACK_KIND }
            val v = list.firstOrNull { it.receiver.track?.kind == MediaStreamTrack.VIDEO_TRACK_KIND }
            own = a to v
            a?.let { it.direction = RTCRtpTransceiverDirection.SEND_ONLY; it.sender.replaceTrack(audioTrack) }
            v?.let { it.direction = RTCRtpTransceiverDirection.SEND_ONLY; it.sender.replaceTrack(screenTrack ?: videoTrack) }
        }

        fun setTrack(kind: String, track: MediaStreamTrack) { (if (kind == "audio") own?.first else own?.second)?.sender?.replaceTrack(track) }

        fun close() { closed = true; runCatching { pc.close() } }

        override fun onIceCandidate(candidate: RTCIceCandidate) { if (!closed) send(JSONObject().put("candidate", candidate(candidate))) }
        override fun onAddTrack(receiver: RTCRtpReceiver, mediaStreams: Array<out MediaStream>) {
            val owner = mediaStreams.firstOrNull()?.id() ?: return
            if (own == null) return
            val track = receiver.track
            setRemote(owner) { it.copy(connected = true, video = (track as? VideoTrack) ?: it.video, camera = track is VideoTrack || it.camera) }
        }
        override fun onConnectionChange(state: RTCPeerConnectionState) {
            when (state) {
                RTCPeerConnectionState.CONNECTED -> status(if (_ui.value?.room == true) "В комнате" else "Подключено")
                RTCPeerConnectionState.FAILED -> { status("Восстанавливаем соединение…"); scope.launch(signaling) { delay(1500); if (sfu === this@SfuLink) connectSfu() } }
                else -> {}
            }
        }
    }

    private fun JSONArray?.strings(): List<String> = this?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
}
