package io.cipherion.app.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.uploadMedia
import org.json.JSONArray
import org.json.JSONObject

/** Фоны профиля: верх → середина → низ, как profileColors в public/profile-studio.js. */
val ProfileColors = mapOf(
    "Lavender" to listOf(0xFFC08BF0, 0xFF9A63DC, 0xFF5A2F9E), "Sunset" to listOf(0xFFFFAD6B, 0xFFF0628A, 0xFF6A2AD0), "Ocean" to listOf(0xFF3CC9F5, 0xFF2F7BFF, 0xFF13307A),
    "Rose" to listOf(0xFFFF92C0, 0xFFDF5596, 0xFF6E1C4F), "Mint" to listOf(0xFF4FD8A8, 0xFF1F9F85, 0xFF0C4F4A), "Gold" to listOf(0xFFF5C45A, 0xFFD98A2B, 0xFF6A3A0C),
    "Cherry" to listOf(0xFFFF6577, 0xFFC8234D, 0xFF470A22), "Sky" to listOf(0xFF7CC4FF, 0xFF4F8EF5, 0xFF24459E), "Aurora" to listOf(0xFF57E6C1, 0xFF5B6CF0, 0xFF3A1F78),
    "Neon" to listOf(0xFFFF4FD8, 0xFF7A3CFF, 0xFF1B0F4A), "Gradient" to listOf(0xFFFF8A7A, 0xFFB95AD0, 0xFF3D2A8A), "Emerald" to listOf(0xFF1FAE7F, 0xFF13785C, 0xFF0A3D31),
    "Space" to listOf(0xFF41308A, 0xFF1F1B52, 0xFF0B0B22), "Glass" to listOf(0xFF6A8EA6, 0xFF3D5A6C, 0xFF1B2A34), "Minimal" to listOf(0xFF55606B, 0xFF353D45, 0xFF1C2126),
    "Photo" to listOf(0xFF2C4F44, 0xFF1C3A31, 0xFF0E1F1A),
).mapValues { (_, v) -> v.map { Color(it) } }

private val Labels = mapOf("Lavender" to "Лаванда", "Sunset" to "Закат", "Ocean" to "Океан", "Rose" to "Роза", "Mint" to "Мята", "Gold" to "Золото", "Cherry" to "Вишня", "Sky" to "Небо",
    "Emerald" to "Изумруд", "Glass" to "Стекло", "Aurora" to "Сияние", "Gradient" to "Градиент", "Space" to "Космос", "Neon" to "Неон", "Minimal" to "Минимализм", "Photo" to "Фото",
    "None" to "Без эффекта", "Crystal" to "Кристалл", "Energy" to "Энергия", "Seasonal" to "Сезонная", "Pumpkin" to "🎃 Тыква", "Slime" to "🧪 Слизь", "Ghost" to "👻 Призрак", "Witch" to "🧙 Ведьма",
    "Sparkles" to "Искры", "Flame" to "Огонь", "Snow" to "Снег", "Stars" to "Звёзды", "off" to "Выключено", "slow" to "Медленно", "normal" to "Обычно", "plain" to "Однотонное",
    "gradient" to "Градиент", "grid" to "Сетка", "random" to "Случайно", "diagonal" to "По диагонали", "wave" to "Волна")
private val Frames = listOf("None", "Glass", "Emerald", "Crystal", "Aurora", "Neon", "Minimal", "Energy", "Seasonal", "Pumpkin", "Slime", "Ghost", "Witch")
private val Effects = listOf("None", "Sparkles", "Emerald", "Flame", "Snow", "Aurora", "Stars")
private val Accents = listOf("#83d9b5", "#7ecbff", "#a99bff", "#ff9ec4", "#ffb36b", "#ffd36e", "#ff7b7b", "#e9f2ef")
private val Badges = listOf("✦", "💎", "👑", "⭐", "🔥", "⚡", "🌙", "🍀", "🦋", "🎧", "🚀", "❤️")
private val PatternSets = listOf("✨⭐🌙", "❤️💖💕", "🎄❄️🎁", "🎃👻🦇", "🌸🌿🍃", "🔥⚡💥", "🐱🐾🧶", "🎮🕹️👾")

private fun hex(s: String?, fallback: Color = Color(0xFF83D9B5)) = runCatching { Color(android.graphics.Color.parseColor(s)) }.getOrDefault(fallback)
private fun emojiList(s: String): List<String> {
    val it = java.text.BreakIterator.getCharacterInstance(); it.setText(s)
    val out = mutableListOf<String>(); var start = it.first(); var end = it.next()
    while (end != java.text.BreakIterator.DONE) { s.substring(start, end).trim().takeIf { t -> t.isNotEmpty() }?.let(out::add); start = end; end = it.next() }
    return out
}

/** Фон и узор профиля — общий для студии и карточки собеседника. */
@Composable
fun ProfileBackdrop(p: JSONObject, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val colors = ProfileColors[p.optString("background")] ?: ProfileColors.getValue("Emerald")
    val accent = hex(p.optString("accent").ifBlank { null })
    val emoji = p.optJSONArray("patternEmoji")?.let { a -> (0 until a.length()).map { a.optString(it) }.filter { !it.startsWith(":") } }.orEmpty()
    BoxWithConstraints(modifier.background(Brush.verticalGradient(colors))) {
        Box(Modifier.matchParentSize().background(Brush.radialGradient(listOf(accent.copy(alpha = .3f), Color.Transparent), radius = 600f)))
        p.optString("cover").takeIf { it.isNotBlank() }?.let { cover ->
            coil.compose.AsyncImage(CipherionApp.repo.api.mediaUrl(cover), null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, alpha = .55f, modifier = Modifier.matchParentSize())
        }
        if (emoji.isNotEmpty()) {
            var seed = 42L
            fun rand(): Float { seed = (seed * 1664525 + 1013904223) and 0xffffffffL; return seed / 4294967296f }
            val count = p.optDouble("patternDensity", 14.0).toInt().coerceIn(4, 60)
            val size = p.optDouble("patternSize", 30.0).toFloat()
            val opacity = p.optDouble("patternOpacity", .2).toFloat()
            repeat(count) { i ->
                val x = 6 + rand() * 88; val y = 4 + rand() * 60; val rot = if (p.optBoolean("patternRotation")) (rand() - .5f) * 60 else 0f
                val big = i < 4
                Text(emoji[i % emoji.size], fontSize = (size * if (big) .8f else .5f).sp, color = Color.White.copy(alpha = if (big) 1f else maxOf(.25f, opacity + .15f)),
                    modifier = Modifier.offset(maxWidth * (x / 100f) - 12.dp, maxHeight * (y / 100f) - 12.dp).rotate(rot))
            }
        }
        content()
    }
}

/** Студия профиля (public/profile-studio.js): фон, узор, рамка, значок, цвета, обложка, ссылки и фото. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileStudioPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val me = repo.me ?: return
    val scope = rememberCoroutineScope()
    var p by remember { mutableStateOf<JSONObject?>(null) }
    var vip by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var presets by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var busy by remember { mutableStateOf(false) }
    var presetName by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(tick) {
        runCatching { repo.api.obj("/profile") }.onSuccess { r -> p = r.optJSONObject("profile") ?: JSONObject(); vip = r.optBoolean("vip"); error = null }.onFailure { error = humanError(it) }
        presets = runCatching { repo.api.arr("/profile-presets").let { a -> (0 until a.length()).map { a.getJSONObject(it) } } }.getOrDefault(emptyList())
    }
    fun edit(change: JSONObject.() -> Unit) { p = JSONObject((p ?: JSONObject()).toString()).apply(change) }
    var uploadTarget by remember { mutableStateOf("") }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        uri ?: return@rememberLauncherForActivityResult
        busy = true
        scope.act(context) {
            try {
                val video = uploadTarget == "videoAvatar"
                val id = repo.uploadMedia(repo.media.prepare(uri, !video))
                when (uploadTarget) {
                    "gallery" -> edit { put("gallery", (optJSONArray("gallery") ?: JSONArray()).put(id)) }
                    else -> edit { put(uploadTarget, id) }
                }
            } finally { busy = false }
        }
    }
    SettingsPageFrame("Оформление профиля", onClose) {
        val cur = p
        if (cur == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        // Предпросмотр
        ProfileBackdrop(cur, Modifier.padding(top = 8.dp).fillMaxWidth().height(260.dp).clip(RoundedCornerShape(24.dp))) {
            Column(Modifier.fillMaxWidth().padding(top = 36.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                val frame = cur.optString("frame", "None")
                Box(if (frame != "None") Modifier.border(3.dp, Brush.sweepGradient(listOf(hex(cur.optString("accent")), Color.White, hex(cur.optString("accent")))), CircleShape).padding(4.dp) else Modifier) {
                    Avatar(me.name, me.avatar, 86.dp)
                }
                val nameColor = hex(cur.optString("nameColor").ifBlank { "#ffffff" }, Color.White)
                Text(me.name + "  " + cur.optString("badge").ifBlank { if (vip) "✦" else "" },
                    style = androidx.compose.ui.text.TextStyle(brush = if (cur.optString("nameStyle") == "gradient") Brush.horizontalGradient(listOf(nameColor, hex(cur.optString("accent")))) else null),
                    color = if (cur.optString("nameStyle") == "gradient") Color.Unspecified else nameColor, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 10.dp))
                Text("в сети" + cur.optString("status").takeIf { it.isNotBlank() }?.let { " · $it" }.orEmpty(), color = Color.White.copy(alpha = .8f), fontSize = 13.sp)
            }
        }
        if (!vip) Hint("Фон, узор, рамки, эффекты, значок и видео-аватар доступны с Cipherion VIP. Статус, «О себе», ссылки и 2 фото — бесплатно.")
        Caption("Статус и о себе")
        InputField("Статус", cur.optString("status"), { v -> edit { put("status", v.take(80)) } })
        InputField("О себе", cur.optString("description"), { v -> edit { put("description", v.take(if (vip) 2000 else 300)) } }, singleLine = false)
        Caption("Ссылки (до ${if (vip) 10 else 3})")
        val links = cur.optJSONArray("links")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
        InputField(null, links.joinToString("\n"), { v -> edit { put("links", JSONArray(v.split("\n").map { it.trim() }.take(if (vip) 10 else 3))) } }, "https://…  (каждая с новой строки)", singleLine = false)
        Caption("Фото профиля (до ${if (vip) 10 else 2})")
        val gallery = cur.optJSONArray("gallery")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            gallery.forEach { id ->
                coil.compose.AsyncImage(repo.api.mediaUrl(id), null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop,
                    modifier = Modifier.size(74.dp).clip(RoundedCornerShape(12.dp)).clickable { edit { put("gallery", JSONArray(gallery - id)) } })
            }
            Box(Modifier.size(74.dp).clip(RoundedCornerShape(12.dp)).background(c.text.copy(alpha = .07f)).clickable(enabled = !busy) { uploadTarget = "gallery"; pick.launch("image/*") }, contentAlignment = Alignment.Center) {
                Text(if (busy) "…" else "+", color = c.text, fontSize = 26.sp)
            }
        }
        Hint("Нажмите на фото, чтобы убрать его.")
        Caption("Фон")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ProfileColors.forEach { (k, cols) ->
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.clickable { edit { put("background", k) } }) {
                    Box(Modifier.size(52.dp).clip(RoundedCornerShape(14.dp)).background(Brush.verticalGradient(cols))
                        .border(if (cur.optString("background", "Emerald") == k) 2.dp else 0.dp, c.accent, RoundedCornerShape(14.dp)))
                    Text(Labels[k] ?: k, color = c.muted, fontSize = 10.sp)
                }
            }
        }
        Caption("Акцент")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Accents.forEach { a -> Box(Modifier.size(32.dp).clip(CircleShape).background(hex(a)).border(if (cur.optString("accent") == a) 2.dp else 0.dp, c.text, CircleShape).clickable { edit { put("accent", a) } }) }
        }
        Caption("Цвет и стиль имени")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("#ffffff", "#ffd36e", "#83d9b5", "#7ecbff", "#ff9ec4", "#a99bff").forEach { a ->
                Box(Modifier.size(32.dp).clip(CircleShape).background(hex(a)).border(if (cur.optString("nameColor") == a) 2.dp else 0.dp, c.accent, CircleShape).clickable { edit { put("nameColor", a) } })
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { listOf("plain", "gradient").forEach { k -> Chip(Labels.getValue(k), cur.optString("nameStyle", "plain") == k) { edit { put("nameStyle", k) } } } }
        Caption("VIP-значок")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Badges.forEach { b -> Chip(b, cur.optString("badge") == b) { edit { put("badge", b) } } }
        }
        Caption("Рамка аватара")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Frames.forEach { k -> Chip(Labels[k] ?: k, cur.optString("frame", "None") == k) { edit { put("frame", k) } } }
        }
        Caption("Эффект")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Effects.forEach { k -> Chip(Labels[k] ?: k, cur.optString("effect", "None") == k) { edit { put("effect", k) } } }
        }
        Caption("Узор из эмодзи (до 6)")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Chip("Без узора", (cur.optJSONArray("patternEmoji")?.length() ?: 0) == 0) { edit { put("patternEmoji", JSONArray()) } }
            PatternSets.forEach { set -> Chip(set) { edit { put("patternEmoji", JSONArray(emojiList(set))) } } }
        }
        InputField("Свои эмодзи", (0 until (cur.optJSONArray("patternEmoji")?.length() ?: 0)).joinToString("") { cur.getJSONArray("patternEmoji").optString(it) }.takeIf { !it.contains(":") } ?: "",
            { v -> edit { put("patternEmoji", JSONArray(emojiList(v).take(6))) } }, "🌟🌈🍓")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { listOf("grid", "random", "diagonal", "wave").forEach { k -> Chip(Labels.getValue(k), cur.optString("patternLayout", "diagonal") == k) { edit { put("patternLayout", k) } } } }
        listOf(Triple("patternSize", "Размер узора", 14f..80f), Triple("patternDensity", "Плотность узора", 4f..60f), Triple("patternOpacity", "Прозрачность узора", 0f..1f), Triple("glow", "Свечение", 0f..1f)).forEach { (key, label, range) ->
            Text(label, color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(start = 6.dp, top = 6.dp))
            Slider(cur.optDouble(key, range.start.toDouble()).toFloat().coerceIn(range), { v -> edit { put(key, if (range.endInclusive > 1f) Math.round(v).toDouble() else Math.round(v * 100) / 100.0) } },
                valueRange = range, colors = SliderDefaults.colors(thumbColor = c.accent, activeTrackColor = c.accent))
        }
        Group {
            ToggleRow("Поворот элементов узора", cur.optBoolean("patternRotation")) { v -> edit { put("patternRotation", v) } }
            RowDivider()
            ToggleRow("Плавное движение фона", cur.optString("motion", "off") != "off", "На телефоне показывается без анимации") { v -> edit { put("motion", if (v) "slow" else "off") } }
        }
        Caption("Обложка и видео-аватар")
        Group {
            NavRow(if (cur.optString("cover").isBlank()) "Выбрать обложку" else "Сменить обложку") { uploadTarget = "cover"; pick.launch("image/*") }
            if (cur.optString("cover").isNotBlank()) { RowDivider(); NavRow("Убрать обложку", danger = true) { edit { put("cover", "") } } }
            RowDivider()
            NavRow(if (cur.optString("videoAvatar").isBlank()) "Видео-аватар (MP4)" else "Сменить видео-аватар") { uploadTarget = "videoAvatar"; pick.launch("video/mp4") }
            if (cur.optString("videoAvatar").isNotBlank()) { RowDivider(); NavRow("Убрать видео-аватар", danger = true) { edit { put("videoAvatar", "") } } }
        }
        PrimaryButton(if (busy) "Загрузка…" else "Сохранить оформление", enabled = !busy) {
            scope.act(context, "Профиль обновлён") {
                val body = JSONObject(cur.toString()).apply {
                    put("links", JSONArray((0 until (optJSONArray("links")?.length() ?: 0)).map { getJSONArray("links").optString(it) }.filter { it.isNotBlank() }))
                }
                p = repo.api.obj("/profile", "PATCH", body)
            }
        }
        if (vip) {
            Caption("Мои стили")
            Group {
                presets.forEachIndexed { i, pr ->
                    if (i > 0) RowDivider()
                    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(pr.optString("title"), color = c.text, fontSize = 14.sp, modifier = Modifier.weight(1f))
                        TextButton({ val d = pr.optJSONObject("data") ?: JSONObject(); edit { d.keys().forEach { k -> put(k, d.get(k)) } } }) { Text("Применить", color = c.accent, fontSize = 13.sp) }
                        TextButton({ scope.act(context) { repo.api.call("/profile-presets", "DELETE", JSONObject().put("id", pr.getString("id"))); tick++ } }) { Text("Удалить", color = c.danger, fontSize = 13.sp) }
                    }
                }
                if (presets.isNotEmpty()) RowDivider()
                NavRow("Сохранить текущий стиль") { presetName = "Мой стиль" }
            }
        }
    }
    presetName?.let { name ->
        AlertDialog(onDismissRequest = { presetName = null }, containerColor = MenuBg,
            title = { Text("Название стиля", color = c.text) },
            text = { InputField(null, name, { presetName = it.take(80) }) },
            confirmButton = { TextButton({
                val cur = p ?: return@TextButton
                val data = JSONObject(); listOf("background", "frame", "effect", "patternLayout", "motion", "nameStyle", "patternSize", "patternDensity", "patternOpacity", "patternBlur", "patternSpacing", "glow", "patternRotation", "patternMotion", "patternEmoji", "accent", "nameColor")
                    .forEach { k -> if (cur.has(k)) data.put(k, cur.get(k)) }
                presetName = null
                scope.act(context, "Стиль сохранён") { repo.api.call("/profile-presets", "POST", JSONObject().put("title", name).put("data", data)); tick++ }
            }) { Text("Сохранить", color = c.accent) } },
            dismissButton = { TextButton({ presetName = null }) { Text("Отмена", color = c.muted) } })
    }
}
