package io.cipherion.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Message
import io.cipherion.app.data.playTreat
import io.cipherion.app.data.yearReview
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.util.Calendar

// Сезонные события сайта (public/newyear.js, public/halloween.js) в облегчённом виде:
// баннеры, темы, призрачные сообщения, «Сладость или гадость» и «Итоги года» — без снега, тумана и летучих мышей.

val NewYearThemes = listOf("Зимняя ночь", "Ёлка")
val HalloweenThemes = listOf("Ночь тыкв", "Зелье")

private fun yearKey() = Calendar.getInstance().get(Calendar.YEAR).toString()

object Season {
    private val repo get() = CipherionApp.repo
    private fun server(key: String) = repo.serverInfo.value.optJSONObject(key)
    val halloweenOpen get() = server("halloween")?.optBoolean("active") == true
    val newYearOpen get() = server("newYear")?.optBoolean("active") == true
    val reviewOpen get() = server("newYear")?.optBoolean("review") == true
    val reviewYear get() = server("newYear")?.optInt("year") ?: Calendar.getInstance().get(Calendar.YEAR)
    val newYearAt get() = server("newYear")?.optLong("at") ?: 0L
    fun halloween(s: JSONObject) = halloweenOpen && s.optBoolean("halloween", true)
    fun newYear(s: JSONObject) = newYearOpen && s.optBoolean("newYear", true)
}

/** Призрачные сообщения и игра — только в личных чатах и группах (ghostAllowed на сайте). */
fun ghostAllowed(kind: String?) = kind == "direct" || kind == "group"

/** Баннер над списком чатов: Новый год или Хэллоуин, скрывается до следующего года. */
@Composable
fun SeasonBanner(onReview: () -> Unit, onOpen: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    val s by repo.settings.collectAsState()
    repo.serverInfo.collectAsState().value
    val ny = Season.newYear(s) && s.optString("newYearBanner") != yearKey()
    val hw = Season.halloween(s) && s.optString("halloweenBanner") != yearKey()
    if (!ny && !hw) return
    val shape = RoundedCornerShape(18.dp)
    val colors = if (ny) listOf(Color(0x332B6CFF), Color(0x2EC13DFF), Color(0x26FFD166)) else listOf(Color(0x33FF8A2B), Color(0x2E7A3DC1), Color(0x2614051F))
    Box(Modifier.padding(start = 24.dp, end = 24.dp, top = 10.dp, bottom = 4.dp).fillMaxWidth().clip(shape)
        .background(Brush.linearGradient(colors)).border(1.dp, if (ny) Color(0x449FC2FF) else Color(0x44FF9A3D), shape)
        .shine().clickable { if (ny && Season.reviewOpen) onReview() else onOpen() }) {
        if (ny && s.optBoolean("newYearGarland", true)) Garland(Modifier.align(Alignment.TopCenter))
        val lit = ny && s.optBoolean("newYearGarland", true)
        Row(Modifier.padding(start = 14.dp, end = 40.dp, top = if (lit) 22.dp else 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(if (ny) "🎄" else "🎃", fontSize = 32.sp, modifier = Modifier.bob(if (ny) 4f else 6f, if (ny) 3200 else 2600))
            Column(Modifier.padding(start = 12.dp)) {
                if (ny) {
                    val left = ((Season.newYearAt - System.currentTimeMillis()) / 86_400_000).toInt()
                    Text("Новый год в Cipherion", color = c.text, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    Text(when {
                        Season.reviewOpen -> "Итоги ${Season.reviewYear} года готовы — нажмите, чтобы посмотреть"
                        left > 0 -> "До Нового года ${daysWord(left)} · итоги года — с 28 декабря"
                        else -> "С Новым годом! Темы «Зимняя ночь» и «Ёлка» — в настройках"
                    }, color = c.muted, fontSize = 12.sp, lineHeight = 15.6.sp)
                } else {
                    Text("Тыквенный ноябрь", color = c.text, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    Text("Темы, призрачные сообщения и игра «Сладость или гадость»", color = c.muted, fontSize = 12.sp, lineHeight = 15.6.sp)
                }
            }
        }
        Box(Modifier.align(Alignment.TopEnd).padding(8.dp).size(26.dp).clip(CircleShape).clickable {
            scope.launch { runCatching { repo.updateSettings { it.put(if (ny) "newYearBanner" else "halloweenBanner", yearKey()) } } }
        }, contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Close, "Скрыть", tint = c.muted, modifier = Modifier.size(15.dp)) }
    }
}

fun daysWord(n: Int) = "$n " + when { n % 10 == 1 && n % 100 != 11 -> "день"; n % 10 in 2..4 && n % 100 !in 12..14 -> "дня"; else -> "дней" }

/** «Сезонные события» в настройках: оформление, темы, призрачные сообщения, итоги года. */
@Composable
fun SeasonsPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val s by repo.settings.collectAsState()
    var review by remember { mutableStateOf(false) }
    if (review) { YearReviewScreen { review = false }; return }
    fun set(key: String, v: Any) = scope.act(context) { repo.updateSettings { it.put(key, v) } }
    fun theme(name: String, prevKey: String, list: List<String>) = scope.act(context, "Тема «$name» включена") {
        repo.updateSettings { if (it.optString("theme") !in list) it.put(prevKey, it.optString("theme", "Emerald")); it.put("theme", name); it.remove("accent") }
    }
    SettingsPageFrame("Сезонные события", onClose) {
        Caption("Новый год")
        Group {
            ToggleRow("Новогоднее оформление", s.optBoolean("newYear", true), detail = if (Season.newYearOpen) "Баннер и темы до 14 февраля" else "Сезон начнётся 1 декабря") { set("newYear", it) }
            RowDivider()
            ToggleRow("Снегопад", s.optBoolean("newYearFx", true), detail = "Падающий снег поверх приложения") { set("newYearFx", it) }
            RowDivider()
            ToggleRow("Гирлянда", s.optBoolean("newYearGarland", true), detail = "Огоньки на новогоднем баннере") { set("newYearGarland", it) }
            if (Season.reviewOpen) { RowDivider(); NavRow("Итоги ${Season.reviewYear} года", detail = "Ваш год в цифрах") { review = true } }
        }
        Row(Modifier.padding(horizontal = 4.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NewYearThemes.forEach { t -> Chip((if (t == "Ёлка") "🎄 " else "❄️ ") + t, s.optString("theme") == t) { theme(t, "newYearPrevTheme", NewYearThemes) } }
        }
        Caption("Хэллоуин")
        Group {
            ToggleRow("Хэллоуин-оформление", s.optBoolean("halloween", true), detail = if (Season.halloweenOpen) "Баннер и темы до 30 ноября" else "Сезон — с 1 по 30 ноября") { set("halloween", it) }
            RowDivider()
            ToggleRow("Летучие мыши и туман", s.optBoolean("halloweenFx", true), detail = "Анимация поверх приложения") { set("halloweenFx", it) }
            RowDivider()
            ToggleRow("Принимать призрачные сообщения", s.optBoolean("ghostMessages", true), detail = "Исчезают через минуту после прочтения") { set("ghostMessages", it) }
        }
        Row(Modifier.padding(horizontal = 4.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            HalloweenThemes.forEach { t -> Chip((if (t == "Зелье") "🧪 " else "🎃 ") + t, s.optString("theme") == t) { theme(t, "halloweenPrevTheme", HalloweenThemes) } }
        }
        Hint("Снег, гирлянда, туман и летучие мыши с сайта в приложении не показываются: они нагружают телефон. Темы, баннеры, игра и итоги года работают так же.")
    }
}

/** Карточка «Сладость или гадость» (treatCard на сайте). */
@Composable
fun TreatCard(m: Message, mine: Boolean) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val result = m.raw?.optJSONObject("game")?.optJSONObject("result")
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.padding(vertical = 4.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        if (result != null) {
            Text(result.optString("emoji"), fontSize = 44.sp)
            Text(result.optString("text"), color = c.text, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Text(result.optString("name") + " выбрал(а) «" + (if (result.optString("choice") == "treat") "Сладость" else "Гадость") + "»", color = c.muted, fontSize = 12.sp, textAlign = TextAlign.Center)
        } else {
            Text("🎃", fontSize = 44.sp)
            Text("Сладость или гадость?", color = c.text, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            if (mine) Text("Ждём, кто сыграет", color = c.muted, fontSize = 12.sp)
            else Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("treat" to "🍬 Сладость", "trick" to "👻 Гадость").forEach { (k, t) ->
                    Chip(t) {
                        if (busy) return@Chip
                        busy = true
                        scope.launch {
                            runCatching { repo.playTreat(m, k) }.onSuccess { r -> r?.let { emojiBurst(it.optString("emoji", "🎃")) } }.onFailure { toastText(context, humanError(it)) }
                            busy = false
                        }
                    }
                }
            }
        }
    }
}

/** «Итоги года» (newyear.js → /api/year-review): статичные слайды, листаются нажатием. */
@Composable
fun YearReviewScreen(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var page by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) { runCatching { repo.yearReview() }.onSuccess { data = it }.onFailure { error = humanError(it) } }
    BackHandler(onBack = onClose)
    val d = data
    val slides: List<Triple<String, String, String>> = if (d == null) emptyList() else buildList {
        val year = d.optInt("year")
        add(Triple("🎄", "Ваш $year год в Cipherion", "Только цифры: содержимое зашифрованных сообщений не читается"))
        val n = d.optInt("messages")
        add(Triple("💬", "$n " + plural(n, "сообщение", "сообщения", "сообщений"), d.opt("percentile").takeIf { it is Number }?.let { "Больше, чем у $it% пользователей" } ?: "В ${d.optInt("chats")} " + plural(d.optInt("chats"), "чате", "чатах", "чатах")))
        add(Triple("📅", daysWord(d.optInt("activeDays")) + " на связи", "Самая длинная серия — " + daysWord(d.optInt("streak")) + " подряд"))
        val month = d.optString("peakMonthName").takeUnless { it.isBlank() || it == "null" }
        val weekday = d.optString("peakWeekdayName").takeUnless { it.isBlank() || it == "null" }
        if (month != null) add(Triple("🗓️", "Самый активный месяц — $month", weekday?.let { "Любимый день недели — $it" } ?: ""))
        d.optJSONArray("people")?.takeIf { it.length() > 0 }?.let { a ->
            add(Triple("🤝", "Ближе всех", (0 until a.length()).joinToString("\n") { i -> a.getJSONObject(i).let { p -> p.optJSONObject("user")?.optString("name").orEmpty() + " — " + p.optInt("messages") } }))
        }
        d.optJSONObject("reactions")?.let { r ->
            val top = r.optJSONArray("top")?.let { a -> (0 until a.length()).joinToString(" ") { a.getJSONObject(it).optString("emoji") } }.orEmpty()
            add(Triple("❤️", "Реакций: поставили ${r.optInt("given")}, получили ${r.optInt("received")}", if (top.isNotBlank()) "Любимые: $top" else ""))
        }
        d.optJSONObject("calls")?.let { cl -> if (cl.optInt("count") > 0 || d.optInt("stories") > 0) add(Triple("📞", "Звонков: ${cl.optInt("count")} · ${cl.optInt("minutes")} мин", "Историй опубликовано: ${d.optInt("stories")}")) }
        d.optJSONObject("sticker")?.let { st -> add(Triple(st.optString("emoji").ifBlank { "🎨" }, "Стикер года", (st.optString("label").ifBlank { "Любимый стикер" }) + " — " + st.optInt("count") + " раз")) }
        d.optJSONObject("persona")?.let { p -> add(Triple(p.optString("emoji"), p.optString("title"), p.optString("text"))) }
        add(Triple("✨", "С Новым годом!", "Спасибо, что были с нами в $year году"))
    }
    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0xFF070D24), Color(0xFF1A1440), Color(0xFF0A1838))))
        .clickable { if (slides.isNotEmpty()) { if (page < slides.size - 1) page++ else onClose() } }) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(20.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                slides.indices.forEach { i -> Box(Modifier.weight(1f).height(3.dp).clip(RoundedCornerShape(2.dp)).background(Color.White.copy(alpha = if (i <= page) .9f else .25f))) }
                Box(Modifier.padding(start = 8.dp).size(36.dp).clip(CircleShape).clickable(onClick = onClose), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Close, "Закрыть", tint = Color.White) }
            }
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                val sl = slides.getOrNull(page)
                if (sl == null) Text(error ?: "Считаем ваш год…", color = Color.White.copy(alpha = .8f), fontSize = 16.sp, textAlign = TextAlign.Center)
                else Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(sl.first, fontSize = 72.sp)
                    Text(sl.second, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, lineHeight = 34.sp, modifier = Modifier.padding(top = 16.dp))
                    if (sl.third.isNotBlank()) Text(sl.third, color = Color(0xFFD6ECFF), fontSize = 16.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 12.dp))
                }
            }
            if (slides.isNotEmpty()) Row(Modifier.fillMaxWidth()) {
                Text("Назад", color = Color.White.copy(alpha = if (page > 0) .8f else .3f), fontSize = 15.sp, modifier = Modifier.clip(RoundedCornerShape(50)).clickable(enabled = page > 0) { page-- }.padding(14.dp))
                Box(Modifier.weight(1f))
                Text(if (page < slides.size - 1) "Дальше" else "Готово", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(Color.White.copy(alpha = .16f)).clickable { if (page < slides.size - 1) page++ else onClose() }.padding(horizontal = 20.dp, vertical = 12.dp))
            }
        }
    }
}

private fun plural(n: Int, one: String, few: String, many: String) = when { n % 10 == 1 && n % 100 != 11 -> one; n % 10 in 2..4 && n % 100 !in 12..14 -> few; else -> many }
