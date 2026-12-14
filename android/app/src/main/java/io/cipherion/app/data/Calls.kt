package io.cipherion.app.data

import android.content.Context
import android.media.AudioManager
import android.util.Log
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
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.AudioTrack
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.MediaStreamTrack
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.RtpTransceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Звонки, совместимые с веб-клиентом (public/calls.js и public/sfu-client.js):
 * - личные и небольшие групповые — напрямую между участниками («perfect negotiation»: первым предлагает
 *   «невежливая» сторона, у кого id меньше; вежливая ждёт до 6 секунд);
 * - групповые с сервером звонков (SFU) и голосовые комнаты — одно соединение с сервером, он делает все предложения.
 * Сигналы идут через POST /api/call-action {action: signal} и приходят событием «signal» потока /api/events.
 */
object Calls {
    private const val TAG = "CipherionCalls"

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
        /** Идёт демонстрация экрана вместо камеры. */
        val screen: Boolean = false,
        val speaker: Boolean = false,
        val started: Long = 0,
        val localVideo: VideoTrack? = null,
        val listener: Boolean = false,
    )

    private val _ui = MutableStateFlow<Ui?>(null)
    val ui: StateFlow<Ui?> = _ui.asStateFlow()

    private lateinit var app: Context
    private lateinit var repo: Repository
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    @OptIn(ExperimentalCoroutinesApi::class)
    private val signaling = Dispatchers.IO.limitedParallelism(1)

    val egl: EglBase by lazy { EglBase.create() }
    private var factory: PeerConnectionFactory? = null
    private var iceServers: List<PeerConnection.IceServer> = emptyList()
    private var call: JSONObject? = null
    private var me: String = ""
    private var audioTrack: AudioTrack? = null
    private var videoTrack: VideoTrack? = null
    private var videoSource: VideoSource? = null
    private var capturer: CameraVideoCapturer? = null
    private var textures: SurfaceTextureHelper? = null
    private val peers = mutableMapOf<String, Peer>()
    private var sfu: SfuLink? = null
    private var ping: Job? = null
    private var generation = 0
    private var savedAudioMode = AudioManager.MODE_NORMAL
    var onIncoming: ((JSONObject) -> Unit)? = null
    var onEnded: ((String) -> Unit)? = null

    fun init(context: Context, repository: Repository) { app = context.applicationContext; repo = repository }

    // ---------- события сервера ----------

    /** Событие «call»: начало, изменения состава и завершение звонка (callView на сервере). */
    fun onCall(data: JSONObject) = scope.launch {
        val id = data.optString("id")
        val state = data.optString("state")
        val cur = _ui.value
        if (data.optBoolean("room") && cur?.id != id && state != "ended") return@launch
        if (state in setOf("ended", "declined", "missed", "removed")) {
            if (cur?.id == id) { stop(); onEnded?.invoke(when (state) { "missed" -> "Пропущенный звонок"; "declined" -> "Звонок отклонён"; else -> "Звонок завершён" }) }
            return@launch
        }
        val participants = data.optJSONArray("participants").strings()
        if (state == "active" && cur?.phase == Phase.INCOMING && cur.id == id && me in participants) { stop(); return@launch } // принят на другом устройстве
        if (state == "ringing" && data.optString("caller") != me && cur == null) {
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

    /** Событие «signal»: {call, from, signal} — от участника или от сервера звонков (from = "sfu"). */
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
        } catch (e: Exception) { Log.w(TAG, "signal", e) }
    }

    /** После переподключения потока событий: звонок мог закончиться или начаться, пока связи не было. */
    fun reconnect() = scope.launch {
        val active = runCatching { repo.api.arr("/calls/active") }.getOrNull() ?: return@launch
        val list = (0 until active.length()).map { active.getJSONObject(it) }
        val cur = _ui.value
        if (cur != null && cur.phase != Phase.INCOMING) {
            if (list.none { it.optString("id") == cur.id }) { stop(); return@launch }
            if (call?.optBoolean("sfu") == true) connectSfu() else peers.values.forEach { it.restart() }
        } else if (cur == null) list.firstOrNull { it.optString("state") == "ringing" }?.let { onCall(it) }
    }

    // ---------- действия ----------

    /** Позвонить в чат (личный или группа), как start() на сайте. */
    suspend fun start(chat: Chat, video: Boolean) {
        if (_ui.value != null) throw IllegalStateException("Сначала завершите текущий звонок")
        me = repo.me?.id ?: return
        val ticket = ++generation
        _ui.value = Ui("", chat.id, chat.title, video, Phase.OUTGOING, false, "Подготовка…", listOf(me), camera = video, speaker = video)
        try {
            media(video)
            loadIce()
            val r = repo.api.obj("/calls", "POST", JSONObject().put("chat", chat.id).put("video", video))
            if (ticket != generation) { runCatching { action(r.optString("id"), "leave") }; return }
            call = r
            _ui.update { it?.copy(id = r.optString("id"), status = if (chat.kind == "direct") "Звоним…" else "Ждём участников…", participants = r.optJSONArray("participants").strings()) }
            CallService.start(app, chat.title, video)
            startPing()
            if (r.optBoolean("sfu")) connectSfu()
        } catch (e: Exception) { stop(); throw e }
    }

    /** Войти в голосовую комнату группы или трансляцию канала (room() на сайте). */
    suspend fun room(chat: Chat) {
        val cur = _ui.value
        if (cur?.room == true && cur.chat == chat.id) return
        if (cur != null) throw IllegalStateException("Сначала завершите текущий звонок")
        me = repo.me?.id ?: return
        val listener = chat.kind == "channel" && !chat.staff
        ++generation
        _ui.value = Ui("", chat.id, chat.title, false, Phase.ACTIVE, true, if (listener) "Подключение к трансляции…" else "Подключение к комнате…", listOf(me), listener = listener, mic = !listener, speaker = true)
        try {
            media(false)
            if (listener) audioTrack?.setEnabled(false)
            loadIce()
            val r = repo.api.obj("/calls", "POST", JSONObject().put("chat", chat.id).put("room", true))
            call = r
            _ui.update { it?.copy(id = r.optString("id"), started = System.currentTimeMillis()) }
            action(r.optString("id"), "join")
            CallService.start(app, chat.title, false)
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
        _ui.update { it?.copy(phase = Phase.ACTIVE, status = "Соединение…", camera = data.optBoolean("video"), speaker = data.optBoolean("video"), started = System.currentTimeMillis()) }
        try {
            media(data.optBoolean("video"))
            loadIce()
            if (ticket != generation) return
            action(data.optString("id"), "join")
            CallService.start(app, cur.title, data.optBoolean("video"))
            startPing()
            if (data.optBoolean("sfu")) connectSfu()
            else for (remote in data.optJSONArray("participants").strings()) if (remote != me) peer(remote)
        } catch (e: Exception) { stop(); throw e }
    }

    /** Присоединиться к уже идущему звонку группы (из списка звонков). */
    suspend fun join(data: JSONObject) {
        if (_ui.value != null) throw IllegalStateException("Сначала завершите текущий звонок")
        val chat = repo.chats.value.firstOrNull { it.id == data.optString("chat") }
        if (data.optBoolean("room")) { room(chat ?: throw IllegalStateException("Чат недоступен")); return }
        call = data
        _ui.value = Ui(data.optString("id"), data.optString("chat"), chat?.title ?: data.optString("name"), data.optBoolean("video"), Phase.INCOMING, false, "", data.optJSONArray("participants").strings())
        accept()
    }

    data class HistoryItem(val id: String, val chat: String, val title: String, val kind: String, val outgoing: Boolean, val video: Boolean, val status: String, val created: Long)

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
        audioTrack?.setEnabled(on)
        _ui.update { it?.copy(mic = on) }
    }

    fun toggleSpeaker() {
        val on = !(_ui.value?.speaker ?: false)
        audio().isSpeakerphoneOn = on
        _ui.update { it?.copy(speaker = on) }
    }

    /** Камера: выключить/включить; если её не было — добавить (как #toggle-camera на сайте). */
    fun toggleCamera() = scope.launch(signaling) {
        val track = videoTrack
        if (track != null) {
            val on = !track.enabled(); track.setEnabled(on)
            _ui.update { it?.copy(camera = on) }
        } else {
            val added = withContext(Dispatchers.Main) { createVideo() } ?: return@launch
            for (p in peers.values) if (p.attached) p.pc.addTrack(added, listOf("local"))
            sfu?.setTrack("video", added)
            _ui.update { it?.copy(camera = true, localVideo = added) }
        }
        val on = videoTrack?.enabled() == true
        for (p in peers.values) if (p.attached) p.send(JSONObject().put("camera", on))
    }

    fun switchCamera() { capturer?.switchCamera(null) }

    // ---------- демонстрация экрана (как getDisplayMedia на сайте) ----------

    private var screenCapturer: org.webrtc.ScreenCapturerAndroid? = null
    private var screenTrack: VideoTrack? = null
    private var screenHelper: SurfaceTextureHelper? = null
    private var screenSource: org.webrtc.VideoSource? = null

    /** Отдать в звонок видео: экран, камеру или ничего — у всех собеседников и на сервере звонков. */
    private fun useOutgoingVideo(track: VideoTrack?) {
        for (p in peers.values) if (p.attached) {
            val sender = p.pc.senders.firstOrNull { it.track()?.kind() == "video" }
            if (sender != null) sender.setTrack(track, false) else if (track != null) p.pc.addTrack(track, listOf("local"))
            p.send(JSONObject().put("camera", track != null && track.enabled()))
        }
        track?.let { sfu?.setTrack("video", it) }
    }

    /** data — результат системного запроса MediaProjectionManager.createScreenCaptureIntent(). */
    fun startScreenShare(data: android.content.Intent) = scope.launch(signaling) {
        if (screenCapturer != null || _ui.value == null) return@launch
        // Android 14: служба переднего плана с типом mediaProjection должна работать до захвата экрана.
        CallService.start(app, _ui.value?.title ?: "Cipherion", videoTrack != null, screen = true)
        kotlinx.coroutines.delay(400)
        val track = withContext(Dispatchers.Main) {
            runCatching {
                val cap = org.webrtc.ScreenCapturerAndroid(data, object : android.media.projection.MediaProjection.Callback() { override fun onStop() { stopScreenShare() } })
                val helper = SurfaceTextureHelper.create("screen", egl.eglBaseContext)
                val source = factory().createVideoSource(true)
                cap.initialize(helper, app, source.capturerObserver)
                val dm = app.resources.displayMetrics
                val scale = 1280f / maxOf(dm.widthPixels, dm.heightPixels).coerceAtLeast(1)
                cap.startCapture((dm.widthPixels * minOf(1f, scale)).toInt() / 2 * 2, (dm.heightPixels * minOf(1f, scale)).toInt() / 2 * 2, 15)
                screenCapturer = cap; screenHelper = helper; screenSource = source
                factory().createVideoTrack("screen0", source)
            }.getOrNull()
        } ?: return@launch
        screenTrack = track
        useOutgoingVideo(track)
        _ui.update { it?.copy(screen = true, localVideo = track) }
    }

    fun stopScreenShare() = scope.launch(signaling) {
        val cap = screenCapturer ?: return@launch
        screenCapturer = null
        val camera = videoTrack
        useOutgoingVideo(camera)
        _ui.update { it?.copy(screen = false, localVideo = camera, camera = camera?.enabled() == true) }
        val helper = screenHelper; val source = screenSource; val track = screenTrack
        screenHelper = null; screenSource = null; screenTrack = null
        withContext(Dispatchers.Main) {
            runCatching { cap.stopCapture() }; runCatching { cap.dispose() }
            runCatching { track?.dispose() }; runCatching { source?.dispose() }; runCatching { helper?.dispose() }
        }
        _ui.value?.let { CallService.start(app, it.title, videoTrack != null) }
    }

    // ---------- медиа ----------

    private fun factory(): PeerConnectionFactory = factory ?: run {
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(app).createInitializationOptions())
        val adm = JavaAudioDeviceModule.builder(app).setUseHardwareAcousticEchoCanceler(true).setUseHardwareNoiseSuppressor(true).createAudioDeviceModule()
        PeerConnectionFactory.builder()
            .setAudioDeviceModule(adm)
            .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
            .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
            .createPeerConnectionFactory().also { factory = it }
    }

    private fun audio() = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private suspend fun media(video: Boolean) = withContext(Dispatchers.Main) {
        val f = factory()
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("googAutoGainControl", "true"))
        }
        audioTrack = f.createAudioTrack("audio0", f.createAudioSource(constraints)).apply { setEnabled(true) }
        val am = audio()
        savedAudioMode = am.mode
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        am.isSpeakerphoneOn = video
        if (video) createVideo()?.let { v -> _ui.update { it?.copy(localVideo = v, camera = true) } }
    }

    /** Фронтальная камера 960×540, как ideal-ограничения на сайте. */
    private fun createVideo(): VideoTrack? {
        val enumerator = Camera2Enumerator(app)
        val name = enumerator.deviceNames.firstOrNull { enumerator.isFrontFacing(it) } ?: enumerator.deviceNames.firstOrNull() ?: return null
        val cap = enumerator.createCapturer(name, null) ?: return null
        val helper = SurfaceTextureHelper.create("camera", egl.eglBaseContext)
        val source = factory().createVideoSource(false)
        cap.initialize(helper, app, source.capturerObserver)
        cap.startCapture(960, 540, 30)
        capturer = cap; textures = helper; videoSource = source
        return factory().createVideoTrack("video0", source).also { videoTrack = it }
    }

    private suspend fun loadIce() {
        val cfg = repo.api.obj("/rtc-config")
        val list = cfg.optJSONArray("iceServers") ?: JSONArray()
        iceServers = (0 until list.length()).mapNotNull { list.optJSONObject(it) }.map { s ->
            val urls = when (val u = s.opt("urls")) { is JSONArray -> u.strings(); is String -> listOf(u); else -> emptyList() }
            PeerConnection.IceServer.builder(urls).apply {
                s.optString("username").takeIf { it.isNotEmpty() }?.let { setUsername(it) }
                s.optString("credential").takeIf { it.isNotEmpty() }?.let { setPassword(it) }
            }.createIceServer()
        }
    }

    private fun rtcConfig(relayOnly: Boolean) = PeerConnection.RTCConfiguration(iceServers).apply {
        sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
        bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
        rtcpMuxPolicy = PeerConnection.RtcpMuxPolicy.REQUIRE
        iceTransportsType = if (relayOnly) PeerConnection.IceTransportsType.RELAY else PeerConnection.IceTransportsType.ALL
        continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
        iceCandidatePoolSize = 2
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
        screenCapturer?.let { cap -> screenCapturer = null; runCatching { cap.stopCapture() }; runCatching { cap.dispose() } }
        screenTrack = null; screenSource = null; screenHelper?.let { runCatching { it.dispose() } }; screenHelper = null
        ping?.cancel(); ping = null
        val links = peers.values.toList(); peers.clear()
        val link = sfu; sfu = null
        val cap = capturer; capturer = null
        val helper = textures; textures = null
        val vs = videoSource; videoSource = null
        val at = audioTrack; audioTrack = null
        val vt = videoTrack; videoTrack = null
        call = null
        _ui.value = null
        if (::app.isInitialized) {
            CallService.stop(app)
            runCatching { val am = audio(); am.isSpeakerphoneOn = false; am.mode = savedAudioMode }
        }
        scope.launch(signaling) {
            links.forEach { runCatching { it.close() } }
            runCatching { link?.close() }
            runCatching { cap?.stopCapture() }; runCatching { cap?.dispose() }
            runCatching { helper?.dispose() }
            runCatching { vt?.dispose() }; runCatching { vs?.dispose() }; runCatching { at?.dispose() }
        }
    }

    // ---------- соединение с участником ----------

    private fun peer(remote: String): Peer = peers[remote] ?: Peer(remote).also { peers[remote] = it; it.begin() }

    private suspend fun SdpObserverCall(block: (SdpObserver) -> Unit) = suspendCancellableCoroutine { cont ->
        block(object : SdpObserver {
            override fun onCreateSuccess(p0: SessionDescription?) {}
            override fun onSetSuccess() { if (cont.isActive) cont.resume(Unit) }
            override fun onCreateFailure(p0: String?) { if (cont.isActive) cont.resumeWithException(IllegalStateException(p0)) }
            override fun onSetFailure(p0: String?) { if (cont.isActive) cont.resumeWithException(IllegalStateException(p0)) }
        })
    }

    private suspend fun createAnswer(pc: PeerConnection): SessionDescription = suspendCancellableCoroutine { cont ->
        pc.createAnswer(object : SdpObserver {
            override fun onCreateSuccess(p0: SessionDescription) { if (cont.isActive) cont.resume(p0) }
            override fun onSetSuccess() {}
            override fun onCreateFailure(p0: String?) { if (cont.isActive) cont.resumeWithException(IllegalStateException(p0)) }
            override fun onSetFailure(p0: String?) {}
        }, MediaConstraints())
    }

    private fun description(d: SessionDescription) = JSONObject().put("type", d.type.canonicalForm()).put("sdp", d.description)
    private fun candidate(c: IceCandidate) = JSONObject().put("candidate", c.sdp).put("sdpMid", c.sdpMid).put("sdpMLineIndex", c.sdpMLineIndex)
    private fun parseCandidate(o: JSONObject) = IceCandidate(o.optString("sdpMid"), o.optInt("sdpMLineIndex"), o.optString("candidate"))
    private fun parseDescription(o: JSONObject) = SessionDescription(SessionDescription.Type.fromCanonicalForm(o.optString("type")), o.optString("sdp"))

    private class Peer(val remote: String) : PeerConnection.Observer {
        val polite = me > remote // как state.user.id.localeCompare(remote) > 0 (id — латиница и цифры)
        val pc: PeerConnection = factory().createPeerConnection(rtcConfig(call?.optBoolean("relayOnly") == true), this)!!
        var attached = false
        private var makingOffer = false
        private var ignoreOffer = false
        private var answerPending = false
        private val pending = mutableListOf<IceCandidate>()
        private var restarts = 0
        private var attachTimer: Job? = null
        private var failTimer: Job? = null

        fun begin() {
            setRemote(remote) { it }
            if (!polite) scope.launch(signaling) { attach() }
            else attachTimer = scope.launch(signaling) { delay(6000); if (!attached && pc.remoteDescription == null) attach() }
        }

        fun attach() {
            if (attached) return
            attached = true; attachTimer?.cancel()
            audioTrack?.let { pc.addTrack(it, listOf("local")) }
            videoTrack?.let { pc.addTrack(it, listOf("local")) }
            send(JSONObject().put("camera", videoTrack?.enabled() == true))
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
                val ready = !makingOffer && (pc.signalingState() == PeerConnection.SignalingState.STABLE || answerPending)
                val collision = desc.type == SessionDescription.Type.OFFER && !ready
                ignoreOffer = !polite && collision
                if (ignoreOffer) return
                if (collision) SdpObserverCall { pc.setLocalDescription(it, SessionDescription(SessionDescription.Type.ROLLBACK, "")) }
                answerPending = desc.type == SessionDescription.Type.ANSWER
                try { SdpObserverCall { pc.setRemoteDescription(it, desc) } } finally { answerPending = false }
                if (desc.type == SessionDescription.Type.OFFER && !attached) attach()
                pending.forEach { pc.addIceCandidate(it) }; pending.clear()
                if (desc.type == SessionDescription.Type.OFFER) {
                    val answer = createAnswer(pc)
                    SdpObserverCall { pc.setLocalDescription(it, answer) }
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

        fun close() { attachTimer?.cancel(); failTimer?.cancel(); runCatching { pc.dispose() } }

        override fun onRenegotiationNeeded() {
            scope.launch(signaling) {
                try {
                    makingOffer = true
                    SdpObserverCall { pc.setLocalDescription(it) }
                    pc.localDescription?.let { send(JSONObject().put("description", description(it))) }
                } catch (e: Exception) { Log.w(TAG, "offer", e) } finally { makingOffer = false }
            }
        }
        override fun onIceCandidate(c: IceCandidate) { send(JSONObject().put("candidate", candidate(c))) }
        override fun onTrack(transceiver: RtpTransceiver) {
            val track = transceiver.receiver.track()
            if (track is VideoTrack) setRemote(remote) { it.copy(video = track) }
        }
        override fun onConnectionChange(state: PeerConnection.PeerConnectionState) {
            when (state) {
                PeerConnection.PeerConnectionState.CONNECTED -> {
                    failTimer?.cancel(); restarts = 0
                    setRemote(remote) { it.copy(connected = true) }
                    status("Подключено")
                    _ui.update { it?.copy(phase = Phase.ACTIVE, started = if (it.started == 0L) System.currentTimeMillis() else it.started) }
                }
                PeerConnection.PeerConnectionState.FAILED -> { status("Восстанавливаем соединение…"); restart() }
                PeerConnection.PeerConnectionState.DISCONNECTED -> {
                    status("Восстанавливаем соединение…")
                    failTimer?.cancel(); failTimer = scope.launch { delay(4000); if (pc.connectionState() != PeerConnection.PeerConnectionState.CONNECTED) restart() }
                }
                else -> {}
            }
        }
        override fun onSignalingChange(p0: PeerConnection.SignalingState?) {}
        override fun onIceConnectionChange(p0: PeerConnection.IceConnectionState?) {}
        override fun onIceConnectionReceivingChange(p0: Boolean) {}
        override fun onIceGatheringChange(p0: PeerConnection.IceGatheringState?) {}
        override fun onIceCandidatesRemoved(p0: Array<out IceCandidate>?) {}
        override fun onAddStream(p0: MediaStream?) {}
        override fun onRemoveStream(p0: MediaStream?) {}
        override fun onDataChannel(p0: DataChannel?) {}
        override fun onAddTrack(p0: RtpReceiver?, p1: Array<out MediaStream>?) {}
    }

    // ---------- сервер звонков (SFU), public/sfu-client.js ----------

    private suspend fun connectSfu() {
        sfu?.close()
        _ui.update { it?.copy(remotes = emptyMap()) }
        val link = SfuLink(call?.optBoolean("relayOnly") == true)
        sfu = link
        link.send(JSONObject().put("join", true))
    }

    private class SfuLink(relayOnly: Boolean) : PeerConnection.Observer {
        val pc: PeerConnection = factory().createPeerConnection(rtcConfig(relayOnly), this)!!
        private var own: Pair<RtpTransceiver?, RtpTransceiver?>? = null
        private val pending = mutableListOf<IceCandidate>()
        private var closed = false

        fun send(signal: JSONObject) {
            val id = _ui.value?.id ?: return
            scope.launch(Dispatchers.IO) { runCatching { action(id, "signal", JSONObject().put("target", "sfu").put("signal", signal)) } }
        }

        suspend fun handle(signal: JSONObject) {
            if (closed) return
            signal.optJSONObject("description")?.takeIf { it.optString("type") == "offer" }?.let { d ->
                SdpObserverCall { pc.setRemoteDescription(it, parseDescription(d)) }
                if (own == null) attachOwn()
                val answer = createAnswer(pc)
                SdpObserverCall { pc.setLocalDescription(it, answer) }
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
            val list = pc.transceivers
            val a = list.firstOrNull { it.mediaType == MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO }
            val v = list.firstOrNull { it.mediaType == MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO }
            own = a to v
            a?.let { it.direction = RtpTransceiver.RtpTransceiverDirection.SEND_ONLY; it.sender.setTrack(audioTrack, false) }
            v?.let { it.direction = RtpTransceiver.RtpTransceiverDirection.SEND_ONLY; it.sender.setTrack(videoTrack, false) }
        }

        fun setTrack(kind: String, track: MediaStreamTrack) { (if (kind == "audio") own?.first else own?.second)?.sender?.setTrack(track, false) }

        fun close() { closed = true; runCatching { pc.dispose() } }

        override fun onIceCandidate(c: IceCandidate) { if (!closed) send(JSONObject().put("candidate", candidate(c))) }
        override fun onAddTrack(receiver: RtpReceiver, streams: Array<out MediaStream>) {
            val owner = streams.firstOrNull()?.id ?: return
            if (own == null) return
            val track = receiver.track()
            setRemote(owner) { it.copy(connected = true, video = (track as? VideoTrack) ?: it.video, camera = track is VideoTrack || it.camera) }
        }
        override fun onConnectionChange(state: PeerConnection.PeerConnectionState) {
            when (state) {
                PeerConnection.PeerConnectionState.CONNECTED -> status(if (_ui.value?.room == true) "В комнате" else "Подключено")
                PeerConnection.PeerConnectionState.FAILED -> { status("Восстанавливаем соединение…"); scope.launch(signaling) { delay(1500); if (sfu === this@SfuLink) connectSfu() } }
                else -> {}
            }
        }
        override fun onTrack(transceiver: RtpTransceiver) {}
        override fun onRenegotiationNeeded() {}
        override fun onSignalingChange(p0: PeerConnection.SignalingState?) {}
        override fun onIceConnectionChange(p0: PeerConnection.IceConnectionState?) {}
        override fun onIceConnectionReceivingChange(p0: Boolean) {}
        override fun onIceGatheringChange(p0: PeerConnection.IceGatheringState?) {}
        override fun onIceCandidatesRemoved(p0: Array<out IceCandidate>?) {}
        override fun onAddStream(p0: MediaStream?) {}
        override fun onRemoveStream(p0: MediaStream?) {}
        override fun onDataChannel(p0: DataChannel?) {}
    }

    private fun JSONArray?.strings(): List<String> = this?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
}
