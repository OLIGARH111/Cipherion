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
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.graphicsLayer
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

private val AdaptiveSets = listOf("Новый год" to listOf(":ae[v5-newyear-0]", ":ae[v5-newyear-1]", ":ae[v5-newyear-7]"), "Хэллоуин" to listOf(":ae[v5-halloween-0]", ":ae[v5-halloween-1]", ":ae[v5-halloween-2]"),
    "Сифа" to listOf(":ae[v4-sifa-0]", ":ae[v4-sifa-1]", ":ae[v4-sifa-6]"), "Мими" to listOf(":ae[v3-mimi-0]", ":ae[v3-mimi-1]", ":ae[v3-mimi-7]"), "Аура" to listOf(":ae[v3-aura-0]", ":ae[v3-aura-1]", ":ae[v3-aura-2]"))

/** Ползунок студии: значение из профиля, шаг как на сайте. */
@Composable
private fun SliderRow(p: JSONObject, key: String, label: String, range: ClosedFloatingPointRange<Float>, def: Double, step: Float, set: (String, Double) -> Unit) {
    val c = LocalCipher.current
    val v = p.optDouble(key, def).toFloat().coerceIn(range)
    Row(Modifier.padding(start = 6.dp, top = 8.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = c.muted, fontSize = 13.sp, modifier = Modifier.weight(1f))
        Text(if (step >= 1f) v.toInt().toString() else "%.2f".format(v), color = c.text, fontSize = 13.sp)
    }
    LiquidSlider(v, { x -> set(key, (Math.round(x / step) * step).toDouble().let { Math.round(it * 100) / 100.0 }) }, valueRange = range,
        colors = SliderDefaults.colors(thumbColor = c.accent, activeTrackColor = c.accent))
}

/** Цвет: готовые кружки и свой HEX (colorRow на сайте). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColorRow(label: String, value: String, def: String, swatches: List<String>, set: (String) -> Unit) {
    val c = LocalCipher.current
    Caption(label)
    val cur = value.ifBlank { def }.lowercase()
    var custom by remember(cur) { mutableStateOf(cur) }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        swatches.forEach { a ->
            Box(Modifier.size(32.dp).clip(CircleShape).background(hex(a)).border(if (cur == a.lowercase()) 2.dp else 0.dp, c.text, CircleShape).clickable { set(a) })
        }
        Box(Modifier.size(32.dp).clip(CircleShape).background(Brush.sweepGradient(listOf(Color(0xFFFF6B6B), Color(0xFFFFD36E), Color(0xFF83D9B5), Color(0xFF7ECBFF), Color(0xFFA99BFF), Color(0xFFFF6B6B))))
            .border(if (swatches.none { it.lowercase() == cur }) 2.dp else 0.dp, c.text, CircleShape))
    }
    InputField(null, custom, { v -> custom = v.take(7); if (Regex("^#[0-9a-fA-F]{6}$").matches(custom)) set(custom.lowercase()) }, "#83d9b5")
}

private fun hex(s: String?, fallback: Color = Color(0xFF83D9B5)) = runCatching { Color(android.graphics.Color.parseColor(s!!)) }.getOrDefault(fallback)
private fun emojiList(s: String): List<String> {
    val it = java.text.BreakIterator.getCharacterInstance(); it.setText(s)
    val out = mutableListOf<String>(); var start = it.first(); var end = it.next()
    while (end != java.text.BreakIterator.DONE) { s.substring(start, end).trim().takeIf { t -> t.isNotEmpty() }?.let(out::add); start = end; end = it.next() }
    return out
}

/** Фон и узор профиля — превью в студии (profileVisual): анимированный фон, свечение, узор с движением и адаптивными эмодзи. */
@Composable
fun ProfileBackdrop(p: JSONObject, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val accent = hex(p.optString("accent").ifBlank { null })
    val emoji = patternTokens(p)
    BoxWithConstraints(modifier.profileBackground(p).profileGlow(p, 24.dp)) {
        val bw = maxWidth; val bh = maxHeight
        (p.optString("backgroundImage").ifBlank { p.optString("cover") }).takeIf { it.isNotBlank() && it != "null" }?.let { cover ->
            coil3.compose.AsyncImage(CipherionApp.repo.api.mediaUrl(cover), null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop, alpha = .4f, modifier = Modifier.matchParentSize())
        }
        if (emoji.isNotEmpty()) {
            var seed = 42L
            fun rand(): Float { seed = (seed * 1664525 + 1013904223) and 0xffffffffL; return seed / 4294967296f }
            val count = p.optDouble("patternDensity", 14.0).toInt().coerceIn(4, 60)
            val size = p.optDouble("patternSize", 30.0).toFloat()
            val opacity = p.optDouble("patternOpacity", .2).toFloat()
            val drift = p.optBoolean("patternMotion") && motionOn()
            val blur = p.optDouble("patternBlur", 0.0).toFloat().coerceIn(0f, 8f)
            Box(Modifier.matchParentSize().then(if (blur > 0) Modifier.blur(blur.dp) else Modifier)) {
                repeat(count) { i ->
                    val x = 6 + rand() * 88; val y = 4 + rand() * 60; val rot = if (p.optBoolean("patternRotation")) (rand() - .5f) * 60 else 0f
                    val big = i < 4
                    val fs = size * if (big) .8f else .5f
                    Box(Modifier.offset(bw * (x / 100f) - (fs * .6f).dp, bh * (y / 100f) - (fs * .6f).dp).patternDrift(drift, i)
                        .graphicsLayer { alpha = if (big) 1f else maxOf(.25f, opacity + .15f) }.rotate(rot)) {
                        ProfileToken(emoji[i % emoji.size], fs, accent)
                    }
                }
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
                val accent = hex(cur.optString("accent").ifBlank { null })
                Box(Modifier.avatarFrame(cur.optString("frame", "None"), accent)) {
                    val video = cur.optString("videoAvatar").takeIf { it.isNotBlank() && it != "null" }
                    if (video != null) VideoAvatar(video, 86.dp) { Avatar(me.name, me.avatar, 86.dp) } else Avatar(me.name, me.avatar, 86.dp)
                }
                Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val nameColor = hex(cur.optString("nameColor").ifBlank { "#ffffff" }, Color.White)
                    Text(me.name, style = if (cur.optString("nameStyle") == "gradient") androidx.compose.ui.text.TextStyle(brush = Brush.horizontalGradient(listOf(nameColor, accent))) else androidx.compose.ui.text.TextStyle(color = nameColor),
                        fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                    cur.optString("badge").ifBlank { if (vip) "✦" else "" }.takeIf { it.isNotBlank() }?.let { ProfileToken(it, 20f, accent, color = accent) }
                }
                Text("в сети", color = Color.White.copy(alpha = .8f), fontSize = 13.sp)
                cur.optString("status").takeIf { it.isNotBlank() && cur.optLong("statusExpires").let { e -> e == 0L || e > System.currentTimeMillis() } }?.let {
                    Text(it, color = Color.White, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp).clip(RoundedCornerShape(50)).background(Color.White.copy(alpha = .14f)).padding(horizontal = 12.dp, vertical = 3.dp))
                }
            }
        }
        if (!vip) Hint("Рамки, эффекты, анимация фона, свечение, значок и видео-аватар доступны с Cipherion VIP. Фон, цвета, узор и статус — бесплатно.")
        var tab by remember { mutableStateOf("look") }
        Row(Modifier.padding(top = 12.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("look" to "Фон", "pattern" to "Узор", "status" to "Статус", "vip" to "✦ VIP").forEach { (k, t) -> Chip(t, tab == k) { tab = k } }
        }
        when (tab) {
            "look" -> {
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
                Group {
                    NavRow(if (cur.optString("cover").isBlank()) "Фото обложки" else "Заменить фото обложки", detail = "Своё изображение вместо фона") { uploadTarget = "cover"; pick.launch("image/*") }
                    if (cur.optString("cover").isNotBlank()) { RowDivider(); NavRow("Убрать обложку", danger = true) { edit { put("cover", "") } } }
                }
                ColorRow("Акцент", cur.optString("accent"), "#83d9b5", Accents) { v -> edit { put("accent", v) } }
                ColorRow("Цвет имени", cur.optString("nameColor"), "#b8f9dc", listOf("#ffffff", "#b8f9dc", "#ffd36e", "#7ecbff", "#ff9ec4", "#a99bff")) { v -> edit { put("nameColor", v) } }
                SliderRow(cur, "blur", "Размытие стекла", 0f..40f, 20.0, 1f) { k, v -> edit { put(k, v) } }
                SliderRow(cur, "opacity", "Плотность стекла", .25f..1f, .8, .05f) { k, v -> edit { put(k, v) } }
                if (presets.isNotEmpty()) {
                    Caption("Мои пресеты")
                    Group {
                        presets.forEachIndexed { i, pr ->
                            if (i > 0) RowDivider()
                            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(pr.optString("title"), color = c.text, fontSize = 14.sp, modifier = Modifier.weight(1f))
                                TextButton({ val d = pr.optJSONObject("data") ?: JSONObject(); edit { d.keys().forEach { k -> put(k, d.get(k)) } } }) { Text("Применить", color = c.accent, fontSize = 13.sp) }
                                TextButton({ scope.act(context) { repo.api.call("/profile-presets", "DELETE", JSONObject().put("id", pr.getString("id"))); tick++ } }) { Text("Удалить", color = c.danger, fontSize = 13.sp) }
                            }
                        }
                    }
                }
            }
            "pattern" -> {
                Caption("Быстрый выбор")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val now = patternTokens(cur)
                    PatternSets.forEach { set -> Chip(set, now == emojiList(set)) { edit { put("patternEmoji", JSONArray(emojiList(set))) } } }
                    Chip("Без узора", now.isEmpty()) { edit { put("patternEmoji", JSONArray()) } }
                }
                Caption("Адаптивные эмодзи")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val accent = hex(cur.optString("accent").ifBlank { null })
                    AdaptiveSets.forEach { (title, set) ->
                        val active = patternTokens(cur) == set
                        Row(Modifier.clip(RoundedCornerShape(50)).background(if (active) c.accent.copy(alpha = .18f) else c.text.copy(alpha = .07f))
                            .border(1.dp, if (active) c.accent else Color.Transparent, RoundedCornerShape(50))
                            .clickable { edit { put("patternEmoji", JSONArray(set)) } }.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            set.forEach { t -> ProfileToken(t, 16f, accent) }
                            Text(title, color = c.text, fontSize = 13.sp, modifier = Modifier.padding(start = 6.dp))
                        }
                    }
                }
                Hint("Окрашиваются в цвет акцента профиля.")
                Caption("Элементы узора · ${patternTokens(cur).size}/6")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val accent = hex(cur.optString("accent").ifBlank { null })
                    val items = patternTokens(cur)
                    items.forEachIndexed { i, t ->
                        Box(Modifier.size(46.dp).clip(RoundedCornerShape(12.dp)).background(Color(0xFF2A3A35)).clickable { edit { put("patternEmoji", JSONArray(items.filterIndexed { j, _ -> j != i })) } }, contentAlignment = Alignment.Center) {
                            ProfileToken(t, 22f, accent)
                            Text("×", color = Color.White, fontSize = 11.sp, modifier = Modifier.align(Alignment.TopEnd).padding(end = 4.dp))
                        }
                    }
                }
                InputField("Добавить эмодзи", "", { v -> val add = emojiList(v); if (add.isNotEmpty()) edit { put("patternEmoji", JSONArray((patternTokens(this) + add).distinct().take(6))) } }, "🌟🌈🍓")
                Hint("Нажмите на элемент, чтобы убрать его.")
                SliderRow(cur, "patternSize", "Размер", 14f..80f, 30.0, 1f) { k, v -> edit { put(k, v) } }
                SliderRow(cur, "patternDensity", "Плотность", 4f..60f, 24.0, 1f) { k, v -> edit { put(k, v) } }
                SliderRow(cur, "patternOpacity", "Прозрачность", 0f..1f, .2, .05f) { k, v -> edit { put(k, v) } }
                SliderRow(cur, "patternBlur", "Размытие", 0f..8f, 0.0, .5f) { k, v -> edit { put(k, v) } }
                Caption("Расположение")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { listOf("grid", "random", "diagonal", "wave").forEach { k -> Chip(Labels.getValue(k), cur.optString("patternLayout", "diagonal") == k) { edit { put("patternLayout", k) } } } }
                Group { ToggleRow("Случайный поворот", cur.optBoolean("patternRotation")) { v -> edit { put("patternRotation", v) } } }
            }
            "status" -> {
                Caption("Статус")
                InputField(null, cur.optString("status"), { v -> edit { put("status", v.take(80)) } }, "Чем заняты?")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("🎧" to "Слушаю музыку", "💻" to "Работаю", "✈️" to "В пути", "😴" to "Отдыхаю", "📚" to "Учусь").forEach { (e, t) ->
                        Chip("$e $t", cur.optString("status") == t) { edit { put("status", t) } }
                    }
                }
                Caption("Удалить статус")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val exp = cur.optLong("statusExpires")
                    Chip("Не удалять", exp == 0L) { edit { put("statusExpires", 0) } }
                    listOf(3_600_000L to "Через час", 14_400_000L to "Через 4 часа", 86_400_000L to "Через день", 604_800_000L to "Через неделю").forEach { (ms, t) ->
                        Chip(t, exp > 0 && kotlin.math.abs(exp - System.currentTimeMillis() - ms) < 60_000) { edit { put("statusExpires", System.currentTimeMillis() + ms) } }
                    }
                }
                if (cur.optLong("statusExpires") > System.currentTimeMillis()) Hint("Статус исчезнет " + java.text.SimpleDateFormat("d MMM в HH:mm", java.util.Locale("ru")).format(java.util.Date(cur.optLong("statusExpires"))))
                Caption("О себе")
                InputField(null, cur.optString("description"), { v -> edit { put("description", v.take(if (vip) 2000 else 300)) } }, singleLine = false)
                Caption("Ссылки (до ${if (vip) 10 else 3})")
                val links = cur.optJSONArray("links")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
                InputField(null, links.joinToString("\n"), { v -> edit { put("links", JSONArray(v.split("\n").map { it.trim() }.take(if (vip) 10 else 3))) } }, "https://…  (каждая с новой строки)", singleLine = false)
                Caption("Фото профиля (до ${if (vip) 10 else 2})")
                val gallery = cur.optJSONArray("gallery")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    gallery.forEach { id ->
                        coil3.compose.AsyncImage(repo.api.mediaUrl(id), null, imageLoader = CipherionApp.images, contentScale = ContentScale.Crop,
                            modifier = Modifier.size(74.dp).clip(RoundedCornerShape(12.dp)).clickable { edit { put("gallery", JSONArray(gallery - id)) } })
                    }
                    Box(Modifier.size(74.dp).clip(RoundedCornerShape(12.dp)).background(c.text.copy(alpha = .07f)).clickable(enabled = !busy) { uploadTarget = "gallery"; pick.launch("image/*") }, contentAlignment = Alignment.Center) {
                        Text(if (busy) "…" else "+", color = c.text, fontSize = 26.sp)
                    }
                }
                Hint("Нажмите на фото, чтобы убрать его.")
            }
            else -> if (!vip) {
                Column(Modifier.padding(top = 10.dp).fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(c.accent.copy(alpha = .1f)).padding(16.dp)) {
                    Text("✦ VIP-оформление", color = c.text, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    Text("Рамки, эффекты открытия, анимация фона, свечение и градиентное имя доступны с VIP. Фон, цвета, узор и статус — бесплатно.", color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
                }
            } else {
                Caption("Значок у имени")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Badges.forEach { b -> Chip(b, cur.optString("badge", "✦").ifBlank { "✦" } == b) { edit { put("badge", b) } } }
                }
                InputField("Любой эмодзи", Badges.none { it == cur.optString("badge") }.let { if (it) cur.optString("badge").takeIf { b -> !b.startsWith(":") } ?: "" else "" },
                    { v -> emojiList(v).lastOrNull()?.let { b -> edit { put("badge", b) } } }, "🦄")
                Caption("Рамка")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Frames.forEach { k -> Chip(Labels[k] ?: k, cur.optString("frame", "None") == k) { edit { put("frame", k) } } }
                }
                Caption("Эффект открытия")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Effects.forEach { k -> Chip(Labels[k] ?: k, cur.optString("effect", "None") == k) { edit { put("effect", k) }; profileEffect(k, me.id, preview = true) } }
                }
                Caption("Движение фона")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { listOf("off", "slow", "normal").forEach { k -> Chip(Labels.getValue(k), cur.optString("motion", "off").ifBlank { "off" } == k) { edit { put("motion", k) } } } }
                Group { ToggleRow("Движение эмодзи", cur.optBoolean("patternMotion"), "Элементы узора плавно покачиваются") { v -> edit { put("patternMotion", v) } } }
                SliderRow(cur, "glow", "Свечение", 0f..1f, .2, .05f) { k, v -> edit { put(k, v) } }
                Caption("Стиль имени")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { listOf("plain", "gradient").forEach { k -> Chip(Labels.getValue(k), cur.optString("nameStyle", "plain") == k) { edit { put("nameStyle", k) } } } }
                Caption("Видео-аватар")
                Group {
                    NavRow(if (cur.optString("videoAvatar").isBlank()) "Видео-аватар (MP4)" else "Сменить видео-аватар") { uploadTarget = "videoAvatar"; pick.launch("video/mp4") }
                    if (cur.optString("videoAvatar").isNotBlank()) { RowDivider(); NavRow("Убрать видео-аватар", danger = true) { edit { put("videoAvatar", "") } } }
                    RowDivider()
                    NavRow("Сохранить как пресет") { presetName = "Мой стиль" }
                }
            }
        }
        Group { NavRow("Сбросить оформление", danger = true) { edit { listOf("background", "frame", "effect", "patternLayout", "motion", "nameStyle", "patternSize", "patternDensity", "patternOpacity", "patternBlur", "glow", "patternRotation", "patternMotion", "patternEmoji", "accent", "nameColor", "badge", "cover", "blur", "opacity").forEach { remove(it) } } } }
        PrimaryButton(if (busy) "Загрузка…" else "Сохранить оформление", enabled = !busy) {
            scope.act(context, "Профиль обновлён") {
                val body = JSONObject(cur.toString()).apply {
                    put("links", JSONArray((0 until (optJSONArray("links")?.length() ?: 0)).map { getJSONArray("links").optString(it) }.filter { it.isNotBlank() }))
                }
                p = repo.api.obj("/profile", "PATCH", body)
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
