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
import coil3.compose.AsyncImage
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
    LaunchedEffect(story.id, paused) {
        if (paused) return@LaunchedEffect
        progress.animateTo(1f, tween(((1f - progress.value) * 6000).toInt().coerceAtLeast(1), easing = LinearEasing))
        if (index < stories.lastIndex) index++ else onClose()
    }
    Box(Modifier.fillMaxSize().background(Color.Black).pointerInput(stories) {
        detectTapGestures { o -> if (o.x < size.width / 3) { if (index > 0) index-- } else { if (index < stories.lastIndex) index++ else onClose() } }
    }) {
        val bg = parseColor(story.background, Color(0xFF153D32))
        Box(Modifier.fillMaxSize().background(bg), contentAlignment = Alignment.Center) {
            if (story.media != null) AsyncImage(CipherionApp.repo.api.mediaUrl(story.media, preview = story.kind != "photo"), null, imageLoader = CipherionApp.images,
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
