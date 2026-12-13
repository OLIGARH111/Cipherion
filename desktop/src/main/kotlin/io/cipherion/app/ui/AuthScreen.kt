package io.cipherion.app.ui

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.ApiException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.cos
import kotlin.math.sin

/** Слайды приветствия — те же, что FEATURES в веб-версии (auth-flow). */
private data class Feature(val emoji: String, val orbit: List<String>, val color: Color, val title: String, val text: String)
private val features = listOf(
    Feature("🔐", listOf("🔑", "🛡️", "🔒"), Color(0xFF2FBF7A), "Сквозное шифрование", "Секретные чаты, которые не прочитает никто, кроме вас и собеседника"),
    Feature("✨", listOf("💡", "📝", "🪄"), Color(0xFF8B6CFF), "AI-помощник в чате", "Подскажет ответ, перескажет переписку и поможет написать сообщение"),
    Feature("📞", listOf("🎥", "🎧", "📡"), Color(0xFF2F8FE8), "Звонки в HD", "Аудио- и видеозвонки с кем угодно, прямо из чата"),
    Feature("🎨", listOf("🖼️", "🌌", "🌈"), Color(0xFFFF7A45), "Обои от ИИ", "Опишите идею — и ИИ нарисует обои для любого чата"),
    Feature("🎭", listOf("😎", "🔥", "🎉"), Color(0xFFE94D8B), "Живые стикеры и истории", "Анимированные стикеры, кружки и истории для друзей"),
    Feature("👥", listOf("🙋", "🧑‍💻", "🙌"), Color(0xFF14B8A6), "Сколько угодно аккаунтов", "Переключайтесь между аккаунтами в одно касание"),
)

@Composable
fun AuthScreen() {
    val c = LocalCipher.current
    val context = LocalContext.current
    // intro, login, register, email (вход по коду на почту), reset (новый пароль по ключу восстановления)
    var screen by remember { mutableStateOf("intro") }
    val login = screen != "intro"
    val adding by CipherionApp.repo.adding.collectAsState()
    var qr by remember { mutableStateOf(false) }
    var passkeyBusy by remember { mutableStateOf(false) }
    var passkeyError by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    BackHandler(enabled = login) { screen = "intro" }
    // Быстрый вход, как .auth-quick на сайте: QR-код и ключ доступа.
    val quick: @Composable () -> Unit = {
        Spacer(Modifier.height(10.dp))
        SecondaryPill("▦  Войти по QR-коду") { qr = true }
        passkeyError?.let { Text(it, color = c.danger, fontSize = 13.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 10.dp)) }
    }
    if (qr) QrLoginDialog { qr = false }
    Box(Modifier.fillMaxSize().ambient(c).safeDrawingPadding().imePadding()) {
        // На широком окне, как на сайте: слева приветствие, справа карточка входа.
        val wide = LocalConfiguration.current.screenWidthDp >= 980
        Row(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 40.dp, vertical = 24.dp), horizontalArrangement = Arrangement.spacedBy(80.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
            if (wide) AuthHero()
            Column(Modifier.widthIn(max = 440.dp).fillMaxWidth().heightIn(min = 600.dp).glass(RoundedCornerShape(28.dp), c, shadow = false).padding(horizontal = 24.dp, vertical = 22.dp),
                horizontalAlignment = Alignment.CenterHorizontally) {
                AnimatedContent(screen, label = "auth", transitionSpec = { fadeIn(tween(220)) togetherWith fadeOut(tween(160)) }) { form ->
                    val back = { screen = "intro" }
                    when (form) {
                        "login" -> Column(horizontalAlignment = Alignment.CenterHorizontally) { LoginForm(back, onEmail = { screen = "email" }, onReset = { screen = "reset" }); quick() }
                        "email" -> Column(horizontalAlignment = Alignment.CenterHorizontally) { EmailLoginForm(back, onPassword = { screen = "login" }); quick() }
                        "register" -> RegisterForm(back, child = false)
                        "child" -> RegisterForm(back, child = true)
                        "reset" -> ResetPasswordForm(back)
                        else -> Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Intro()
                            Spacer(Modifier.height(36.dp))
                            PrimaryPill("Создать аккаунт") { screen = "register" }
                            Spacer(Modifier.height(10.dp))
                            SecondaryPill("Войти") { screen = "login" }
                            quick()
                            Text("Создать детский аккаунт", color = c.accent, fontSize = 15.sp, modifier = Modifier.padding(top = 22.dp).clip(RoundedCornerShape(8.dp))
                                .clickable { screen = "child" }.padding(6.dp))
                            if (adding) Text("Отмена — вернуться в текущий аккаунт", color = c.muted, fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp).clip(RoundedCornerShape(8.dp))
                                .clickable { CipherionApp.repo.cancelAddAccount() }.padding(6.dp))
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Intro() {
    val c = LocalCipher.current
    val pager = rememberPagerState { features.size }
    LaunchedEffect(pager.currentPage) { delay(4500); pager.animateScrollToPage((pager.currentPage + 1) % features.size) }
    HorizontalPager(pager, Modifier.fillMaxWidth()) { i ->
        val f = features[i]
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
            Orbit(f)
            Text(f.title, color = c.text, fontSize = 26.sp, fontWeight = FontWeight(560), letterSpacing = (-0.5).sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 26.dp, bottom = 6.dp))
            Text(f.text, color = c.muted, fontSize = 15.sp, lineHeight = 22.sp, textAlign = TextAlign.Center, modifier = Modifier.width(320.dp).heightIn(min = 44.dp))
        }
    }
    Row(Modifier.padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        repeat(features.size) { i ->
            val w by animateDpAsState(if (i == pager.currentPage) 26.dp else 8.dp, label = "dot")
            Box(Modifier.width(w).height(8.dp).clip(RoundedCornerShape(8.dp)).background(if (i == pager.currentPage) c.accent else c.text.copy(alpha = .12f)))
        }
    }
}

/** .intro-stage: ядро с подсветкой, пунктирное кольцо, три спутника на орбите. */
@Composable
private fun Orbit(f: Feature) {
    val spin = rememberInfiniteTransition(label = "orbit")
    val angle by spin.animateFloat(0f, 360f, infiniteRepeatable(tween(14000, easing = LinearEasing)), label = "spin")
    val pulse by spin.animateFloat(.85f, 1f, infiniteRepeatable(tween(1200), RepeatMode.Reverse), label = "pulse")
    Box(Modifier.padding(top = 8.dp).size(220.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.size(220.dp).alpha(.5f).border(1.5.dp, f.color.copy(alpha = .45f), CircleShape))
        Box(Modifier.size(164.dp).rotate(angle).drawBehind {
            drawCircle(f.color.copy(alpha = .45f), style = Stroke(1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 5.dp.toPx()))))
        })
        Box(Modifier.size(104.dp).alpha(pulse).clip(CircleShape).background(Brush.radialGradient(listOf(f.color.copy(alpha = .35f), Color.Transparent)))
            .border(1.5.dp, f.color.copy(alpha = .45f), CircleShape))
        Text(f.emoji, fontSize = 60.sp)
        f.orbit.forEachIndexed { i, e ->
            val a = Math.toRadians((i * 120 - 60).toDouble())
            Box(Modifier.offset((96 * cos(a)).dp, (96 * sin(a)).dp).size(40.dp).clip(CircleShape).background(Color(0xFF111A17)).background(f.color.copy(alpha = .18f))
                .border(1.dp, f.color.copy(alpha = .4f), CircleShape), contentAlignment = Alignment.Center) { Text(e, fontSize = 20.sp) }
        }
    }
}

@Composable
internal fun PrimaryPill(label: String, enabled: Boolean = true, busy: Boolean = false, onClick: () -> Unit) {
    val c = LocalCipher.current
    val shape = RoundedCornerShape(50)
    Box(Modifier.fillMaxWidth().height(54.dp).shadow(14.dp, shape, ambientColor = c.accent.copy(alpha = .4f), spotColor = c.accent.copy(alpha = .4f)).clip(shape)
        .background(Brush.linearGradient(listOf(Color(0xFF92DEBE), c.accent, Color(0xFF5FA98B)))).alpha(if (enabled) 1f else .5f)
        .clickable(enabled = enabled && !busy, onClick = onClick), contentAlignment = Alignment.Center) {
        if (busy) CircularProgressIndicator(Modifier.size(22.dp), color = c.badgeText, strokeWidth = 2.dp)
        else Text(label, color = c.badgeText, fontSize = 16.sp, fontWeight = FontWeight(650))
    }
}

@Composable
internal fun SecondaryPill(label: String, onClick: () -> Unit) {
    val c = LocalCipher.current
    val shape = RoundedCornerShape(50)
    Box(Modifier.fillMaxWidth().height(54.dp).clip(shape).border(1.dp, c.text.copy(alpha = .09f), shape).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        Text(label, color = c.text, fontSize = 16.sp, fontWeight = FontWeight(650))
    }
}

@Composable
internal fun Field(value: String, onChange: (String) -> Unit, label: String, password: Boolean = false, last: Boolean = false, type: KeyboardType = KeyboardType.Ascii, onDone: () -> Unit = {}) {
    val c = LocalCipher.current
    Text(label, color = c.muted, fontSize = 12.sp, modifier = Modifier.fillMaxWidth().padding(start = 4.dp, bottom = 6.dp, top = 12.dp))
    Box(Modifier.fillMaxWidth().height(50.dp).clip(RoundedCornerShape(14.dp)).background(c.text.copy(alpha = .06f)).border(1.dp, c.text.copy(alpha = .09f), RoundedCornerShape(14.dp))
        .padding(horizontal = 14.dp), contentAlignment = Alignment.CenterStart) {
        BasicTextField(value, onChange, singleLine = true, textStyle = TextStyle(color = c.text, fontSize = 16.sp), cursorBrush = SolidColor(c.accent),
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else type, imeAction = if (last) ImeAction.Done else ImeAction.Next),
            keyboardActions = KeyboardActions(onDone = { onDone() }), modifier = Modifier.fillMaxWidth())
    }
}

@Composable
private fun LoginForm(onBack: () -> Unit, onEmail: () -> Unit, onReset: () -> Unit) {
    val c = LocalCipher.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var needCode by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (busy || username.length < 3 || password.isEmpty()) return
        busy = true; error = null
        scope.launch {
            try { CipherionApp.repo.signIn(username, password, code.ifBlank { null }) }
            catch (e: ApiException) { if (e.need == "secondFactor") { needCode = true; error = if (code.isBlank()) null else e.message } else error = e.message }
            catch (e: Exception) { error = "Не удалось подключиться. Проверьте интернет." }
            finally { busy = false }
        }
    }

    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(c.text.copy(alpha = .06f)).border(1.dp, c.text.copy(alpha = .09f), CircleShape).clickable(onClick = onBack),
                contentAlignment = Alignment.Center) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад", tint = c.text, modifier = Modifier.size(20.dp)) }
        }
        Text("🔐", fontSize = 52.sp, modifier = Modifier.padding(top = 18.dp))
        Text("Вход в Cipherion", color = c.text, fontSize = 26.sp, fontWeight = FontWeight(560), letterSpacing = (-0.5).sp, modifier = Modifier.padding(top = 12.dp))
        Text("Введите имя пользователя и пароль", color = c.muted, fontSize = 15.sp, modifier = Modifier.padding(top = 6.dp, bottom = 10.dp))
        Field(username, { username = it.trim() }, "Имя пользователя")
        Field(password, { password = it }, "Пароль", password = true, last = !needCode, onDone = ::submit)
        if (needCode) Field(code, { code = it }, "Код 2FA или резервный код", last = true, onDone = ::submit)
        error?.let { Text(it, color = c.danger, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp)) }
        Spacer(Modifier.height(26.dp))
        PrimaryPill("Войти", enabled = username.length >= 3 && password.isNotEmpty(), busy = busy, onClick = ::submit)
        Text("Войти по коду на почту", color = c.accent, fontSize = 14.sp, modifier = Modifier.padding(top = 18.dp).clip(RoundedCornerShape(8.dp)).clickable(onClick = onEmail).padding(6.dp))
        Text("Забыли пароль?", color = c.accent, fontSize = 14.sp, modifier = Modifier.padding(top = 4.dp).clip(RoundedCornerShape(8.dp)).clickable(onClick = onReset).padding(6.dp))
    }
}

/** Левая часть экрана входа на компьютере (.auth-hero на сайте). */
@Composable
private fun AuthHero() {
    val c = LocalCipher.current
    val context = LocalContext.current
    val logo = remember { runCatching { org.jetbrains.skia.Image.makeFromEncoded(Thread.currentThread().contextClassLoader.getResourceAsStream("icon.png")!!.readBytes()).toComposeImageBitmap() }.getOrNull() }
    Column(Modifier.widthIn(max = 520.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            logo?.let { androidx.compose.foundation.Image(it, null, Modifier.size(44.dp).clip(RoundedCornerShape(11.dp))) }
            Text("Cipherion", color = c.text, fontSize = 19.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(start = 14.dp))
        }
        Text(buildAnnotatedString { append("Общение, которое\n"); withStyle(SpanStyle(color = c.accent)) { append("ощущается живым") } },
            color = c.text, fontSize = 50.sp, lineHeight = 58.sp, fontWeight = FontWeight.Normal, letterSpacing = (-1).sp, modifier = Modifier.padding(top = 36.dp))
        Text("Чаты, группы, звонки и AI-помощник — всё в одном спокойном и понятном пространстве.", color = c.muted, fontSize = 16.sp, lineHeight = 24.sp, modifier = Modifier.padding(top = 20.dp).widthIn(max = 400.dp))
        Spacer(Modifier.height(28.dp))
        listOf("💬" to "Личные чаты, группы и каналы", "📞" to "Аудио- и видеозвонки", "✨" to "AI-помощник прямо в переписке").forEach { (icon, text) ->
            Row(Modifier.padding(bottom = 10.dp).widthIn(max = 400.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(c.text.copy(alpha = .04f))
                .border(1.dp, c.text.copy(alpha = .08f), RoundedCornerShape(12.dp)).padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(34.dp).clip(RoundedCornerShape(9.dp)).background(c.text.copy(alpha = .07f)), contentAlignment = Alignment.Center) { Text(icon, fontSize = 17.sp) }
                Text(text, color = c.text, fontSize = 14.sp, modifier = Modifier.padding(start = 12.dp))
            }
        }
        Text("Что такое Cipherion? →", color = c.accent, fontSize = 14.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 18.dp).clip(RoundedCornerShape(6.dp))
            .clickable { context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(io.cipherion.app.BuildConfig.ORIGIN + "/welcome"))) }.padding(4.dp))
    }
}

