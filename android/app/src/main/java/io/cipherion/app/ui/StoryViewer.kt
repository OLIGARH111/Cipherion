package io.cipherion.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Story

private fun parseColor(hex: String, fallback: Color): Color = runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(fallback)

/** Просмотр историй: полоски прогресса, касание справа — дальше, слева — назад. */
@Composable
fun StoryViewer(stories: List<Story>, onClose: () -> Unit) {
    if (stories.isEmpty()) { onClose(); return }
    var index by remember { mutableIntStateOf(0) }
    val progress = remember { Animatable(0f) }
    val story = stories[index.coerceIn(0, stories.lastIndex)]
    var paused by remember { mutableStateOf(false) }
    BackHandler(onBack = onClose)
    LaunchedEffect(story.id) { CipherionApp.repo.viewStory(story); progress.snapTo(0f) }
    // Видео-история идёт столько, сколько длится ролик (до минуты), и ждёт, пока файл загрузится.
    val isVideo = story.media != null && story.kind == "video"
    var videoMs by remember(story.id) { mutableStateOf<Int?>(null) }
    LaunchedEffect(story.id, paused, videoMs) {
        if (paused || isVideo && videoMs == null) return@LaunchedEffect
        val total = if (isVideo) (videoMs ?: 6000).coerceIn(1000, 60_000) else 6000
        progress.animateTo(1f, tween(((1f - progress.value) * total).toInt().coerceAtLeast(1), easing = LinearEasing))
        if (index < stories.lastIndex) index++ else onClose()
    }
    Box(Modifier.fillMaxSize().background(Color.Black).pointerInput(stories) {
        detectTapGestures { o -> if (o.x < size.width / 3) { if (index > 0) index-- } else { if (index < stories.lastIndex) index++ else onClose() } }
    }) {
        val bg = parseColor(story.background, Color(0xFF153D32))
        Box(Modifier.fillMaxSize().background(bg), contentAlignment = Alignment.Center) {
            if (isVideo) StoryVideo(story.media!!, paused, onReady = { videoMs = it })
            else if (story.media != null) AsyncImage(CipherionApp.repo.api.mediaUrl(story.media), null, imageLoader = CipherionApp.images,
                contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
            if (story.caption.isNotBlank()) Text(story.caption, color = parseColor(story.color, Color.White), fontSize = if (story.media == null) 26.sp else 16.sp,
                textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold,
                modifier = Modifier.align(if (story.media == null) Alignment.Center else Alignment.BottomCenter).navigationBarsPadding().padding(24.dp)
                    .then(if (story.media != null) Modifier.background(Color(0x80000000), RoundedCornerShape(14.dp)).padding(12.dp, 8.dp) else Modifier))
        }
        Column(Modifier.statusBarsPadding().padding(10.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                stories.forEachIndexed { i, _ ->
                    Box(Modifier.weight(1f).height(3.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x55FFFFFF))) {
                        val f = when { i < index -> 1f; i == index -> progress.value; else -> 0f }
                        Box(Modifier.fillMaxWidth(f).height(3.dp).background(Color.White))
                    }
                }
            }
            Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Avatar(story.author.name, story.author.avatar, 36.dp)
                Column(Modifier.weight(1f).padding(start = 10.dp)) {
                    Text(story.author.name, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    Text(listTime(story.created), color = Color(0xCCFFFFFF), fontSize = 12.sp)
                }
                Box(Modifier.size(40.dp).clip(CircleShape).clickable(onClick = onClose), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Close, "Закрыть", tint = Color.White) }
            }
        }
        StoryFooter(story, Modifier.align(Alignment.BottomCenter), onPause = { paused = it }, onDeleted = { if (stories.size <= 1) onClose() else if (index < stories.lastIndex) index++ else index-- })
    }
}


/** Скачанные видео историй: один файл на историю, живут не дольше двух суток. */
private fun storyFile(media: String): java.io.File {
    val dir = CipherionApp.instance.cacheDir.resolve("stories").apply { mkdirs() }
    val old = System.currentTimeMillis() - 2 * 86_400_000L
    dir.listFiles()?.forEach { if (it.lastModified() < old) it.delete() }
    return dir.resolve(media.replace(Regex("[^A-Za-z0-9_-]"), "_") + ".mp4")
}

/**
 * Видео истории. Файл скачивается один раз и играет из кэша: повторный просмотр и прокрутка
 * не тянут его с сервера заново (MediaPlayer по сети при каждом круге запрашивал бы его снова).
 * Картинка — через TextureView: VideoView (SurfaceView) внутри Compose часто остаётся чёрным.
 */
@Composable
private fun StoryVideo(media: String, paused: Boolean, onReady: (Int) -> Unit) {
    var file by remember(media) { mutableStateOf<java.io.File?>(null) }
    var failed by remember(media) { mutableStateOf(false) }
    var player by remember(media) { mutableStateOf<android.media.MediaPlayer?>(null) }
    var shown by remember(media) { mutableStateOf(false) }
    LaunchedEffect(media) {
        val target = storyFile(media)
        if (target.length() > 0) { file = target; return@LaunchedEffect }
        runCatching {
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                val url = CipherionApp.repo.api.mediaUrl(media, preview = false)
                CipherionApp.repo.api.client.newCall(okhttp3.Request.Builder().url(url).build()).execute().use { res ->
                    if (!res.isSuccessful) error("HTTP " + res.code)
                    val part = java.io.File(target.path + ".part")
                    part.outputStream().use { out -> res.body!!.byteStream().copyTo(out) }
                    part.renameTo(target)
                }
            }
        }.onSuccess { file = target }.onFailure { failed = true }
    }
    // Если видео не загрузилось, история всё равно идёт дальше.
    LaunchedEffect(failed) { if (failed) onReady(4000) }
    LaunchedEffect(paused, player) { player?.let { p -> runCatching { if (paused) p.pause() else if (!p.isPlaying) p.start() } } }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val f = file
        if (f != null) androidx.compose.ui.viewinterop.AndroidView({ ctx ->
            android.view.TextureView(ctx).apply {
                surfaceTextureListener = object : android.view.TextureView.SurfaceTextureListener {
                    override fun onSurfaceTextureAvailable(st: android.graphics.SurfaceTexture, w: Int, h: Int) {
                        val mp = android.media.MediaPlayer()
                        runCatching {
                            mp.setDataSource(f.path); mp.setSurface(android.view.Surface(st))
                            mp.setOnPreparedListener { p ->
                                // Вписываем кадр в экран с сохранением пропорций.
                                val vw = p.videoWidth.toFloat(); val vh = p.videoHeight.toFloat()
                                if (vw > 0 && vh > 0 && width > 0 && height > 0) {
                                    val k = minOf(width / vw, height / vh)
                                    setTransform(android.graphics.Matrix().apply { setScale(vw * k / width, vh * k / height, width / 2f, height / 2f) })
                                }
                                p.isLooping = true; p.start(); player = p; onReady(p.duration)
                            }
                            mp.setOnInfoListener { _, what, _ -> if (what == android.media.MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) shown = true; false }
                            mp.setOnErrorListener { _, _, _ -> failed = true; f.delete(); true }
                            mp.prepareAsync()
                        }.onFailure { failed = true; mp.release() }
                    }
                    override fun onSurfaceTextureSizeChanged(st: android.graphics.SurfaceTexture, w: Int, h: Int) {}
                    override fun onSurfaceTextureDestroyed(st: android.graphics.SurfaceTexture): Boolean { player?.release(); player = null; return true }
                    override fun onSurfaceTextureUpdated(st: android.graphics.SurfaceTexture) {}
                }
            }
        }, Modifier.fillMaxSize())
        if (failed) Text("Не удалось загрузить видео", color = Color.White, fontSize = 14.sp)
        else if (!shown) androidx.compose.material3.CircularProgressIndicator(color = Color.White, modifier = Modifier.size(36.dp))
    }
}
