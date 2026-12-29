package io.cipherion.app.ui

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Message
import io.cipherion.app.data.User
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

// Экран профиля как на сайте (profiles.js → extendedProfile, groups.js → groupPanel): шапка с обложкой
// и узором, круглые кнопки действий, карточка сведений, для администратора — список разделов
// с цветными значками, и вкладки «Публикации / Медиа / Файлы / Голосовые / Ссылки / Группы / Участники».

data class RoundAction(val icon: ImageVector, val label: String, val run: () -> Unit)

private val photoColors = HashMap<String, List<Color>>()

/** Цвета фото для фона профиля без VIP (readPhoto): средние цвета строк уменьшенной копии, темнее книзу. */
@Composable
fun rememberPhotoGradient(media: String?): List<Color>? {
    val context = LocalContext.current
    var colors by remember(media) { mutableStateOf(media?.let { photoColors[it] }) }
    LaunchedEffect(media) {
        if (media == null || colors != null) return@LaunchedEffect
        colors = withContext(Dispatchers.IO) {
            runCatching {
                // Маленькая копия фото — для цветов профиля.
                val bytes = CipherionApp.repo.api.client.newCall(okhttp3.Request.Builder().url(CipherionApp.repo.api.mediaUrl(media)).build()).execute().use { if (it.isSuccessful) it.body?.bytes() else null } ?: return@runCatching null
                val bmp = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return@runCatching null
                val small = android.graphics.Bitmap.createScaledBitmap(bmp, 3, 4, true)
                fun row(j: Int, dark: Float): Color {
                    var r = 0; var g = 0; var b = 0
                    for (i in 0 until 3) { val p = small.getPixel(i, j); r += android.graphics.Color.red(p); g += android.graphics.Color.green(p); b += android.graphics.Color.blue(p) }
                    return Color(r / 3 / 255f * (1 - dark), g / 3 / 255f * (1 - dark), b / 3 / 255f * (1 - dark))
                }
                listOf(row(0, 0f), row(2, .28f), row(3, .58f))
            }.getOrNull()
        }?.also { photoColors[media] = it }
    }
    return colors
}

private val Tones = mapOf("green" to Color(0xFF34C759), "blue" to Color(0xFF2F7CF6), "orange" to Color(0xFFFF9F0A), "purple" to Color(0xFFAF52DE),
    "red" to Color(0xFFFF453A), "gray" to Color(0xFF8E8E93), "yellow" to Color(0xFFF5A623), "teal" to Color(0xFF30B0C7))

/** Строка раздела администратора (.cp-row): цветной квадратный значок, название, число, шеврон. */
@Composable
internal fun PanelRow(icon: ImageVector, tone: String, label: String, value: String, first: Boolean, onClick: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(Tones.getValue(tone)), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = Color.White, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f).padding(start = 16.dp)) {
            if (!first) Box(Modifier.fillMaxWidth().height(1.dp).background(c.text.copy(alpha = .1f)))
            Row(Modifier.padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(label, color = c.text, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                if (value.isNotBlank()) Text(value, color = c.text.copy(alpha = .55f), fontSize = 17.sp, modifier = Modifier.padding(start = 8.dp))
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, tint = c.text.copy(alpha = .4f), modifier = Modifier.padding(start = 4.dp, end = 10.dp).size(22.dp))
            }
        }
    }
}

/** Карточка (.tgp-card). */
@Composable
private fun Card(content: @Composable () -> Unit) {
    val c = LocalCipher.current
    val key = remember { Any() }
    Column(Modifier.padding(horizontal = 16.dp, vertical = 6.dp).fillMaxWidth().gooBlob(key, 24.dp).clip(RoundedCornerShape(24.dp)).background(c.glass).border(1.dp, c.hairline, RoundedCornerShape(24.dp))) { content() }
}

@Composable
private fun Field(label: String, first: Boolean, accent: Color, value: @Composable () -> Unit) {
    val c = LocalCipher.current
    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp)) {
        if (!first) Box(Modifier.fillMaxWidth().height(1.dp).background(c.text.copy(alpha = .08f)))
        Column(Modifier.padding(vertical = 12.dp)) {
            Text(label, color = accent.copy(alpha = .9f), fontSize = 14.sp)
            Box(Modifier.padding(top = 2.dp)) { value() }
        }
    }
}

private val Url = Regex("https?://\\S+")

/**
 * Профиль собеседника, группы или канала. [more] — пункты меню «Ещё», [onManage] открывает раздел управления
 * (admins / members / permissions / banned / audit / info), [onChangePhoto] — смена фото сообщества.
 */
@Composable
fun ProfilePanel(
    chat: Chat, me: String, peer: User?, peerData: JSONObject?, staffCount: Int, bannedCount: Int, canEdit: Boolean,
    round: List<RoundAction>, more: List<MenuAction>, onClose: () -> Unit, onManage: (String) -> Unit, onChangePhoto: () -> Unit,
    onPhotos: (List<String>, Int) -> Unit, onOpenMedia: (Message) -> Unit,
) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val community = chat.isGroup || chat.isChannel
    val profile = peerData?.optJSONObject("profile")
    val vip = peerData?.optBoolean("vip") == true
    val accent = if (profile != null && profile.optString("accent").isNotBlank()) profileHex(profile.optString("accent")) else c.accent
    val photo = rememberPhotoGradient(chat.avatar?.takeIf { it.isNotBlank() && (profile?.optString("videoAvatar").isNullOrBlank()) })
    val background = when {
        vip && profile != null -> Modifier.profileBackground(profile)
        photo != null -> Modifier.background(Brush.verticalGradient(0f to photo[0], .5f to photo[1], 1f to photo[2]))
        else -> Modifier.background(Brush.verticalGradient(0f to lerp(Color(0xFF5D6B80), c.accent, .34f), .42f to lerp(c.bg, c.accent, .14f), .7f to c.bg))
    }
    // Вложения: в сообществе — /chats/<id>/shared, в личном чате — уже расшифрованные сообщения этого чата.
    var shared by remember(chat.id) { mutableStateOf<List<Message>?>(null) }
    val all by repo.messages.collectAsState()
    LaunchedEffect(chat.id) {
        if (community) shared = runCatching { repo.api.arr("/chats/${chat.id}/shared").let { a -> (0 until a.length()).mapNotNull { i -> runCatching { repo.reveal(a.getJSONObject(i)) }.getOrNull() } } }.getOrDefault(emptyList())
        else if (all[chat.id] == null) runCatching { repo.loadMessages(chat.id) }
    }
    val pool = (if (community) shared.orEmpty() else all[chat.id].orEmpty().filter { !it.deleted }.reversed())
    val media = pool.filter { it.kind in setOf("photo", "video", "round") && (it.mediaId != null || it.localPath != null) }
    val files = pool.filter { it.kind == "file" && it.mediaId != null }
    val voice = pool.filter { it.kind == "voice" && it.mediaId != null }
    val links = pool.filter { (it.kind == "text" || it.body.isNotBlank()) && Url.containsMatchIn(it.body) }
    val posts = if (chat.isChannel) pool.filter { it.kind != "text" || it.body.isNotBlank() } else emptyList()
    val groups = peerData?.optJSONArray("shared")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()
    val tabs = buildList {
        if (chat.isChannel) add("posts" to "Публикации")
        if (media.isNotEmpty()) add("media" to "Медиа")
        if (files.isNotEmpty()) add("files" to "Файлы")
        if (voice.isNotEmpty()) add("voice" to "Голосовые")
        if (links.isNotEmpty()) add("links" to "Ссылки")
        if (groups.isNotEmpty()) add("groups" to "Группы")
        if (community && (!chat.isChannel || chat.staff)) add("members" to if (chat.isChannel) "Подписчики" else "Участники")
    }
    var tab by remember(chat.id) { mutableStateOf<String?>(null) }
    val current = tab?.takeIf { t -> tabs.any { it.first == t } } ?: tabs.firstOrNull()?.first
    var menu by remember { mutableStateOf(false) }

    val cover = profile?.let { p -> p.optString("backgroundImage").ifBlank { p.optString("cover") }.takeIf { it.isNotBlank() && it != "null" } }
    val title = listOf(chat.title, peerData?.optString("surname").orEmpty()).filter { it.isNotBlank() }.joinToString(" ").ifBlank { chat.title }
    val sub = when {
        peer != null -> if (peer.bot) "бот" else if (peerData?.optBoolean("official") == true) "официальный аккаунт" else lastSeen(peer.online, peer.lastSeen)
        chat.kind == "saved" -> "заметки для себя"
        else -> members(chat.memberCount, chat.isChannel)
    }

    val backdrop = rememberBackdrop()
    val goo = remember { GooField() }
    androidx.compose.runtime.CompositionLocalProvider(LocalGoo provides goo) {
    Box(Modifier.fillMaxSize().background(c.bg)) {
        GooLayer(goo, c.glass.copy(alpha = c.glass.alpha * .5f), c.hairline, Color.Transparent, Modifier.fillMaxSize())
        // Шапка без «барьера»: всё листается под стеклянными кнопками и сливается с ними.
        LazyColumn(Modifier.fillMaxSize().backdropSource(backdrop).then(background), contentPadding = PaddingValues(bottom = 32.dp)) {
            item {
                Box(Modifier.fillMaxWidth()) {
                    if (cover != null) {
                        coil3.compose.AsyncImage(repo.api.mediaUrl(cover), null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
                        Box(Modifier.matchParentSize().background(Brush.verticalGradient(.25f to Color.Transparent, .55f to Color(0x59050A19), 1f to Color(0xC7050A19))))
                    }
                    if (profile != null) HeroPattern(profile, Modifier.matchParentSize())
                    Column(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 14.dp, end = 14.dp, top = if (cover != null) 120.dp else 56.dp, bottom = 18.dp),
                        horizontalAlignment = Alignment.CenterHorizontally) {
                        val gallery = profile?.optJSONArray("gallery")?.let { a -> (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() } }.orEmpty()
                        val photos = (listOfNotNull(chat.avatar?.takeIf { it.isNotBlank() }) + gallery).distinct()
                        Box {
                            Box(Modifier.avatarFrame(profile?.optString("frame", "None") ?: "None", accent).clip(CircleShape)
                                .clickable { if (community && canEdit) onChangePhoto() else if (photos.isNotEmpty()) onPhotos(photos, 0) }) {
                                val video = profile?.optString("videoAvatar")?.takeIf { it.isNotBlank() && it != "null" }
                                if (video != null) VideoAvatar(video, 112.dp) { Avatar(chat.title, chat.avatar, 112.dp, saved = chat.kind == "saved") }
                                else Avatar(chat.title, chat.avatar, 112.dp, saved = chat.kind == "saved")
                            }
                            if (community && canEdit) Box(Modifier.align(Alignment.BottomEnd).offset(x = 4.dp, y = 4.dp).size(36.dp).clip(CircleShape).background(Color.White.copy(alpha = .5f)).padding(3.dp)
                                .clip(CircleShape).background(Color(0xFF2E7D5B)), contentAlignment = Alignment.Center) {
                                Icon(Icons.Outlined.Image, "Изменить фото", tint = Color.White, modifier = Modifier.size(18.dp))
                            }
                        }
                        Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val shadow = Shadow(Color(0x2E000000), androidx.compose.ui.geometry.Offset(0f, 2f), 16f)
                            val nameColor = profile?.optString("nameColor")?.takeIf { it.isNotBlank() }?.let { profileHex(it, Color.White) } ?: Color.White
                            Text(title, fontSize = 28.sp, fontWeight = FontWeight.Bold, lineHeight = 32.sp, textAlign = TextAlign.Center,
                                style = if (profile?.optString("nameStyle") == "gradient" && vip) TextStyle(brush = Brush.horizontalGradient(listOf(nameColor, accent)), shadow = shadow) else TextStyle(color = nameColor, shadow = shadow),
                                modifier = Modifier.weight(1f, fill = false))
                            if (chat.isChannel) Box(Modifier.size(34.dp).clip(RoundedCornerShape(9.dp)).background(Color.White.copy(alpha = .9f)), contentAlignment = Alignment.Center) {
                                Icon(Icons.Outlined.Campaign, "Канал", tint = Color(0xFF1C2126), modifier = Modifier.size(22.dp))
                            }
                            if (peerData?.optBoolean("verified") == true || chat.verified) VerifiedSeal(26.dp)
                            if (vip) {
                                val badge = profile?.optString("badge").orEmpty().ifBlank { peerData?.optString("vipBadge").orEmpty() }.ifBlank { "✦" }
                                if (badge == "✦") Text("VIP", color = Color(0xFF1D1400), fontSize = 14.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = .8.sp,
                                    modifier = Modifier.clip(RoundedCornerShape(7.dp)).background(Brush.linearGradient(listOf(Color(0xFFFFE28A), Color(0xFFF2B53C)))).padding(horizontal = 7.dp, vertical = 1.dp))
                                else ProfileToken(badge, 26f, accent, color = Color(0xFFFFD36E))
                            }
                        }
                        Text(sub, color = if (peer?.online == true) lerp(accent, Color.White, .3f) else Color.White.copy(alpha = .78f), fontSize = 16.sp, modifier = Modifier.padding(top = 4.dp))
                        val status = profile?.takeIf { p -> p.optLong("statusExpires").let { it == 0L || it > System.currentTimeMillis() } }?.optString("status").orEmpty()
                        if (status.isNotBlank()) Text(status, color = Color.White, fontSize = 14.sp,
                            modifier = Modifier.padding(top = 6.dp).clip(RoundedCornerShape(50)).background(Color.White.copy(alpha = .14f)).padding(horizontal = 12.dp, vertical = 3.dp))
                        Row(Modifier.fillMaxWidth().padding(top = 20.dp), horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally)) {
                            round.forEach { a -> RoundButton(a.icon, a.label, Modifier.width(76.dp), a.run) }
                            Box(Modifier.width(76.dp)) {
                                RoundButton(Icons.Outlined.MoreHoriz, if (community) "ещё" else "Ещё", Modifier.fillMaxWidth()) { menu = true }
                                DropdownMenu(menu, { menu = false }, containerColor = MenuBg) {
                                    more.forEach { a ->
                                        DropdownMenuItem({ Text(a.label, color = if (a.danger) c.danger else c.text) }, { menu = false; a.run() },
                                            leadingIcon = { Icon(a.icon, null, tint = if (a.danger) c.danger else c.accent) })
                                    }
                                }
                            }
                        }
                    }
                }
            }
            // Сведения
            item {
                if (community) {
                    if (chat.about.isNotBlank() || canEdit) Card {
                        Field("описание", true, accent) {
                            if (chat.about.isNotBlank()) RichText(chat.about, c.text, 17)
                            else Text("Добавьте описание — его увидят все " + if (chat.isChannel) "подписчики" else "участники", color = c.muted, fontSize = 15.sp, modifier = Modifier.clickable { onManage("info") })
                        }
                    }
                } else if (peerData != null) {
                    val birthday = peerData.optString("birthday").takeIf { it.isNotBlank() && it != "null" }?.let { b ->
                        runCatching { java.text.SimpleDateFormat("d MMMM yyyy", java.util.Locale("ru")).format(java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).parse(b)!!) }.getOrDefault(b)
                    }
                    val rows = listOfNotNull(
                        peer?.username?.let { "@$it" to "имя пользователя" },
                        peerData.optString("phone").takeIf { it.isNotBlank() && it != "null" }?.let { it to "телефон" },
                        peerData.optString("email").takeIf { it.isNotBlank() }?.let { it to "email" },
                        (profile?.optString("description").orEmpty().ifBlank { peerData.optString("bio") }).takeIf { it.isNotBlank() && it != "null" }?.let { it to "о себе" },
                        birthday?.let { it to "день рождения" },
                        peerData.optString("pinned").takeIf { it.isNotBlank() }?.let { it to "закреплено" },
                    )
                    val linkList = profile?.optJSONArray("links")?.let { a -> (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() } }.orEmpty()
                    if (rows.isNotEmpty() || linkList.isNotEmpty()) Card {
                        rows.forEachIndexed { i, (v, k) -> Field(k, i == 0, accent) { RichText(v, c.text, 17) } }
                        if (linkList.isNotEmpty()) Field("ссылки", rows.isEmpty(), accent) {
                            Column {
                                linkList.forEach { l ->
                                    Text(l.removePrefix("https://").removePrefix("http://"), color = accent, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.clickable { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(l))) } }.padding(vertical = 2.dp))
                                }
                            }
                        }
                    }
                } else if (peer?.bot == true && chat.about.isNotBlank()) Card { Field("о боте", true, accent) { RichText(chat.about, c.text, 17) } }
            }
            // Вкладки
            item {
                if (tabs.isEmpty()) {
                    if (shared != null || !community) Text(if (community) "Здесь появятся публикации, фото и файлы" else "Здесь появятся общие фото, файлы, ссылки и группы",
                        color = c.muted, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(24.dp))
                } else Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(50)).background(c.glass).border(1.dp, c.hairline, RoundedCornerShape(50))
                    .horizontalScroll(rememberScrollState()).padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    tabs.forEach { (k, t) ->
                        Text(t, color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
                            modifier = Modifier.widthIn(min = if (tabs.size <= 3) 140.dp else 0.dp).clip(RoundedCornerShape(50)).background(if (k == current) accent.copy(alpha = .3f) else Color.Transparent)
                                .clickable { tab = k }.padding(horizontal = 16.dp, vertical = 9.dp))
                    }
                }
            }
            when (current) {
                "media" -> items(media.chunked(3)) { row ->
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 3.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        row.forEach { m -> MediaTile(m, Modifier.weight(1f).aspectRatio(1f)) { onOpenMedia(m) } }
                        repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
                "files" -> items(files, key = { it.id }) { m -> Box(Modifier.padding(horizontal = 16.dp, vertical = 3.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(c.glass).padding(12.dp)) { FileContent(m, false) } }
                "voice" -> items(voice, key = { it.id }) { m -> Box(Modifier.padding(horizontal = 16.dp, vertical = 3.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(c.glass).padding(12.dp)) { VoiceContent(m, false) } }
                "links" -> items(links, key = { it.id }) { m ->
                    val link = Url.find(m.body)!!.value
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 2.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp))
                        .clickable { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(link))) } }.padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(accent.copy(alpha = .22f)), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Link, null, tint = accent) }
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(link.removePrefix("https://").removePrefix("http://").take(60), color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(m.body.take(90), color = c.muted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                "groups" -> items(groups) { g ->
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 2.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable { pendingOpenChat = g.optString("id") }.padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Avatar(g.optString("title"), g.optString("avatar").takeIf { it.isNotBlank() && it != "null" }, 42.dp)
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(g.optString("title"), color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                            Text(if (g.optString("kind") == "channel") "канал" else "группа", color = c.muted, fontSize = 13.sp)
                        }
                    }
                }
                "posts" -> items(posts.take(100), key = { it.id }) { m ->
                    Column(Modifier.padding(horizontal = 16.dp, vertical = 3.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(c.glass).clickable(onClick = onClose).padding(12.dp)) {
                        if (m.kind in setOf("photo", "video", "round") && m.mediaId != null) MediaTile(m, Modifier.fillMaxWidth().height(180.dp)) { onOpenMedia(m) }
                        if (m.body.isNotBlank()) Box(Modifier.padding(top = 4.dp)) { Text(m.body, color = c.text, fontSize = 15.sp, maxLines = 4, overflow = TextOverflow.Ellipsis) }
                        else if (m.kind !in setOf("photo", "video", "round")) Text(m.preview, color = c.text, fontSize = 15.sp, maxLines = 2)
                        Text(java.text.SimpleDateFormat("d MMM, HH:mm", java.util.Locale("ru")).format(java.util.Date(m.created)), color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
                    }
                }
                "members" -> items(chat.members, key = { it.user.id }) { m ->
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 2.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Avatar(m.user.name, m.user.avatar, 42.dp)
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(m.user.name + if (m.user.id == me) " (вы)" else "", color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                            Text(if (m.user.online) "в сети" else lastSeen(false, m.user.lastSeen), color = if (m.user.online) accent else c.muted, fontSize = 13.sp)
                        }
                        when (m.role) { "owner" -> "владелец"; "admin" -> "админ"; else -> null }?.let { Text(it, color = accent, fontSize = 13.sp) }
                    }
                }
            }
        }
        // Кнопки поверх шапки: закрыть и «Изм.»
        androidx.compose.runtime.CompositionLocalProvider(LocalBackdrop provides backdrop) {
        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(48.dp).liquidPress().gooBlob("close", 24.dp, island = true).glass(CircleShape, c).clickable(interactionSource = null, indication = null, onClick = onClose), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Close, "Закрыть", tint = Color.White, modifier = Modifier.size(24.dp))
            }
            Spacer(Modifier.weight(1f))
            if (community && canEdit) Text("Изм.", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold,
                modifier = Modifier.liquidPress(RoundedCornerShape(50)).gooBlob("edit", 24.dp, island = true).glass(RoundedCornerShape(50), c)
                    .clickable(interactionSource = null, indication = null) { onManage("info") }.padding(horizontal = 18.dp, vertical = 11.dp))
        }
        }
    }
    }
}

/** Круглая кнопка шапки (.tgp-action): стеклянный круг и подпись. */
@Composable
private fun RoundButton(icon: ImageVector, label: String, modifier: Modifier, onClick: () -> Unit) {
    Column(modifier.clip(RoundedCornerShape(14.dp)).clickable(interactionSource = null, indication = null, onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(62.dp).liquidPress().gooBlob(label, 31.dp).clip(CircleShape).background(Color.White.copy(alpha = .16f)).border(1.dp, Color.White.copy(alpha = .22f), CircleShape),
            contentAlignment = Alignment.Center) { Icon(icon, label, tint = Color.White, modifier = Modifier.size(25.dp)) }
        Text(label, color = Color.White, fontSize = 13.sp, maxLines = 1, softWrap = false, modifier = Modifier.padding(top = 6.dp).wrapContentWidth(unbounded = true))
    }
}

/** Кнопки шапки по виду чата, как на сайте. */
fun roundActions(chat: Chat, peer: User?, call: (Boolean) -> Unit, room: () -> Unit, mute: () -> Unit, search: (() -> Unit)?, openChat: () -> Unit): List<RoundAction> {
    val bell = if (chat.muted) Icons.Outlined.NotificationsOff else Icons.Outlined.Notifications
    return when {
        chat.isChannel -> listOf(RoundAction(Icons.Outlined.Mic, "трансляция", room), RoundAction(bell, if (chat.muted) "включить" else "звук", mute), RoundAction(Icons.AutoMirrored.Outlined.Chat, "канал", openChat))
        chat.isGroup -> listOf(RoundAction(Icons.Outlined.Call, "звонок", room), RoundAction(bell, if (chat.muted) "включить" else "звук", mute), RoundAction(Icons.AutoMirrored.Outlined.Chat, "чат", openChat))
        chat.kind == "saved" -> listOfNotNull(search?.let { RoundAction(Icons.Outlined.Search, "Поиск", it) })
        peer?.bot == true -> listOfNotNull(RoundAction(bell, if (chat.muted) "Включить" else "Звук", mute), search?.let { RoundAction(Icons.Outlined.Search, "Поиск", it) })
        else -> listOfNotNull(RoundAction(Icons.Outlined.Call, "Звонок") { call(false) }, RoundAction(Icons.Outlined.Videocam, "Видео") { call(true) },
            RoundAction(bell, if (chat.muted) "Включить" else "Звук", mute), search?.let { RoundAction(Icons.Outlined.Search, "Поиск", it) })
    }
}
