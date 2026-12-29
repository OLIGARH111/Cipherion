package io.cipherion.app.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.ApiException
import io.cipherion.app.data.EmailChallenge
import io.cipherion.app.data.authConfig
import io.cipherion.app.data.emailConfirm
import io.cipherion.app.data.emailStart
import io.cipherion.app.data.registerWithPassword
import io.cipherion.app.data.resetPassword
import kotlinx.coroutines.launch
import org.json.JSONObject

/*
 * Регистрация, вход по коду на почту и восстановление пароля — те же шаги, что в
 * public/email-auth.js и public/password-auth.js: имя и фамилия → email → 6-значный код →
 * (облачный пароль / код 2FA, если включены). Если email на сервере не настроен,
 * регистрация идёт по username и паролю, как в веб-версии.
 */

@Composable
private fun FormHead(emoji: String, title: String, sub: String, onBack: () -> Unit) {
    val c = LocalCipher.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(40.dp).clip(CircleShape).background(c.text.copy(alpha = .06f)).border(1.dp, c.text.copy(alpha = .09f), CircleShape).clickable(onClick = onBack),
            contentAlignment = Alignment.Center) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад", tint = c.text, modifier = Modifier.size(20.dp)) }
    }
    Text(emoji, fontSize = 52.sp, modifier = Modifier.padding(top = 18.dp))
    Text(title, color = c.text, fontSize = 26.sp, fontWeight = FontWeight(560), letterSpacing = (-0.5).sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 12.dp))
    Text(sub, color = c.muted, fontSize = 15.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp, bottom = 10.dp))
}

@Composable
private fun ErrorLine(error: String?) {
    val c = LocalCipher.current
    error?.let { Text(it, color = c.danger, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp)) }
}

private fun validBirth(s: String) = Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(s.trim())

/** Ввод даты рождения как ДД.ММ.ГГГГ → ГГГГ-ММ-ДД для сервера. */
private fun birthIso(s: String): String {
    val m = Regex("^(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})$").find(s.trim()) ?: return s.trim()
    val (d, mo, y) = m.destructured
    return "%s-%02d-%02d".format(y, mo.toInt(), d.toInt())
}

private fun copy(context: Context, text: String) =
    (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Cipherion", text))

/** Показать одноразовый секрет (ключ восстановления, код семьи) перед входом в приложение. */
@Composable
private fun SecretDialog(title: String, text: String, secret: String, onDone: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    AlertDialog(onDismissRequest = {}, containerColor = MenuBg,
        title = { Text(title, color = c.text) },
        text = {
            Column {
                Text(text, color = c.muted, fontSize = 14.sp)
                Text(secret, color = c.text, fontFamily = FontFamily.Monospace, fontSize = 16.sp, modifier = Modifier.padding(top = 12.dp).fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp)).background(c.text.copy(alpha = .06f)).padding(12.dp))
            }
        },
        confirmButton = { TextButton({ copy(context, secret); toastText(context, "Скопировано") }) { Text("Копировать", color = c.accent) } },
        dismissButton = { TextButton(onDone) { Text("Продолжить", color = c.accent, fontWeight = FontWeight.SemiBold) } })
}

@Composable
fun RegisterForm(onBack: () -> Unit, child: Boolean) {
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var config by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(Unit) { config = repo.authConfig() }
    var first by remember { mutableStateOf("") }
    var last by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var birth by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var cloud by remember { mutableStateOf("") }
    var challenge by remember { mutableStateOf<EmailChallenge?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var done by remember { mutableStateOf<JSONObject?>(null) }
    val byEmail = config?.optBoolean("email") == true
    val birthOk = !child || validBirth(birthIso(birth))

    fun finish(r: JSONObject) { if (r.optString("familyCode").isNotBlank()) done = r else repo.signedInWith(r) }
    fun run(block: suspend () -> Unit) {
        if (busy) return
        busy = true; error = null
        scope.launch { try { block() } catch (e: Exception) { error = humanError(e) } finally { busy = false } }
    }

    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        val title = if (child) "Детский аккаунт" else "Новый аккаунт"
        val ch = challenge
        when {
            config == null -> FormHead("✨", title, "Загрузка…", onBack)
            ch != null -> {
                FormHead("📬", "Код из письма", "Мы отправили 6-значный код на ${ch.email}", { challenge = null; code = "" })
                Field(code, { code = it.filter(Char::isDigit).take(6) }, "Код подтверждения", type = KeyboardType.Number)
                Field(cloud, { cloud = it }, "Облачный пароль (необязательно)", password = true, last = true)
                Text("Облачный пароль понадобится при входе на новом устройстве вместе с кодом из письма.", color = LocalCipher.current.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
                ErrorLine(error)
                Spacer(Modifier.height(22.dp))
                PrimaryPill("Создать аккаунт", enabled = code.length == 6, busy = busy) { run { finish(repo.emailConfirm(ch, code, cloudPassword = cloud.ifEmpty { null })) } }
            }
            byEmail -> {
                FormHead(if (child) "🧸" else "✨", title, if (child) "Аккаунт ребёнка привязывается к родителю по коду семьи" else "Как вас зовут?", onBack)
                Field(first, { first = it.take(80) }, "Имя", type = KeyboardType.Text)
                Field(last, { last = it.take(80) }, "Фамилия", type = KeyboardType.Text)
                Field(email, { email = it.trim() }, if (child) "Email родителя или ребёнка" else "Электронная почта", type = KeyboardType.Email)
                if (child) Field(birth, { birth = it.take(10) }, "Дата рождения ребёнка (ДД.ММ.ГГГГ)", last = true, type = KeyboardType.Number)
                ErrorLine(error)
                Spacer(Modifier.height(22.dp))
                PrimaryPill("Получить код", enabled = first.isNotBlank() && last.isNotBlank() && email.contains('@') && birthOk, busy = busy) {
                    run { challenge = repo.emailStart("register", email, first, last, if (child) birthIso(birth) else null) }
                }
            }
            config?.optBoolean("passwordRegistration", true) != false -> {
                FormHead(if (child) "🧸" else "✨", title, "Имя пользователя и пароль", onBack)
                Field(first, { first = it.take(80) }, "Имя", type = KeyboardType.Text)
                Field(username, { username = it.trim().lowercase().take(32) }, "Имя пользователя (латиница, цифры, _)")
                Field(password, { password = it }, "Пароль (от 10 символов)", password = true, last = !child)
                if (child) Field(birth, { birth = it.take(10) }, "Дата рождения ребёнка (ДД.ММ.ГГГГ)", last = true, type = KeyboardType.Number)
                ErrorLine(error)
                Spacer(Modifier.height(22.dp))
                PrimaryPill("Создать аккаунт", enabled = username.length >= 5 && password.length >= 10 && birthOk, busy = busy) {
                    run { finish(repo.registerWithPassword(first.ifBlank { username }, username, password, if (child) birthIso(birth) else null)) }
                }
            }
            else -> {
                FormHead("✨", title, "Регистрация на этом сервере сейчас закрыта.", onBack)
            }
        }
    }
    done?.let { r ->
        SecretDialog("Код семьи", "Передайте этот код родителю: он связывает детский аккаунт с родительским в разделе «Семья». Код действует 24 часа.", r.optString("familyCode")) {
            done = null; repo.signedInWith(r)
        }
    }
}

@Composable
fun EmailLoginForm(onBack: () -> Unit, onPassword: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var cloud by remember { mutableStateOf("") }
    var factor by remember { mutableStateOf("") }
    var need by remember { mutableStateOf(setOf<String>()) }
    var challenge by remember { mutableStateOf<EmailChallenge?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun confirm(ch: EmailChallenge) {
        if (busy) return
        busy = true; error = null
        scope.launch {
            try { repo.signedInWith(repo.emailConfirm(ch, code, cloud.ifEmpty { null }, factor.ifBlank { null })) }
            catch (e: ApiException) {
                if (e.need != null && e.need !in need) { need = need + e.need; error = null } else error = e.message
            } catch (e: Exception) { error = humanError(e) }
            finally { busy = false }
        }
    }

    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        val ch = challenge
        if (ch == null) {
            FormHead("📧", "Вход по почте", "Пришлём код подтверждения на email аккаунта", onBack)
            Field(email, { email = it.trim() }, "Электронная почта", last = true, type = KeyboardType.Email)
            ErrorLine(error)
            Spacer(Modifier.height(22.dp))
            PrimaryPill("Получить код", enabled = email.contains('@'), busy = busy) {
                busy = true; error = null
                scope.launch { try { challenge = repo.emailStart("login", email) } catch (e: Exception) { error = humanError(e) } finally { busy = false } }
            }
            Text("Войти по имени пользователя и паролю", color = c.accent, fontSize = 14.sp, modifier = Modifier.padding(top = 18.dp).clip(RoundedCornerShape(8.dp)).clickable(onClick = onPassword).padding(6.dp))
        } else {
            FormHead("📬", "Введите код", "Если аккаунт с адресом ${ch.email} существует, мы отправили на него код", { challenge = null; need = emptySet(); code = "" })
            Field(code, { code = it.filter(Char::isDigit).take(6) }, "Код из письма", last = need.isEmpty(), type = KeyboardType.Number)
            if ("cloudPassword" in need) Field(cloud, { cloud = it }, "Облачный пароль", password = true, last = "secondFactor" !in need)
            if ("secondFactor" in need) Field(factor, { factor = it }, "Код 2FA или резервный код", last = true)
            ErrorLine(error)
            Spacer(Modifier.height(22.dp))
            PrimaryPill("Войти", enabled = code.length == 6, busy = busy) { confirm(ch) }
        }
    }
}

@Composable
fun ResetPasswordForm(onBack: () -> Unit) {
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var username by remember { mutableStateOf("") }
    var key by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var factor by remember { mutableStateOf("") }
    var needCode by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var result by remember { mutableStateOf<JSONObject?>(null) }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        FormHead("🗝️", "Новый пароль", "Используйте ключ восстановления, сохранённый при создании аккаунта", onBack)
        Field(username, { username = it.trim().lowercase() }, "Имя пользователя")
        Field(key, { key = it }, "Ключ восстановления")
        Field(password, { password = it }, "Новый пароль (от 10 символов)", password = true, last = !needCode)
        if (needCode) Field(factor, { factor = it }, "Код 2FA или резервный код", last = true)
        ErrorLine(error)
        Spacer(Modifier.height(22.dp))
        PrimaryPill("Сменить пароль и войти", enabled = username.length >= 3 && key.length >= 8 && password.length >= 10, busy = busy) {
            busy = true; error = null
            scope.launch {
                try { result = repo.resetPassword(username, key, password, factor.ifBlank { null }) }
                catch (e: ApiException) { if (e.need == "secondFactor" || e.message?.contains("2FA", true) == true || e.message?.contains("код", true) == true && !needCode) { needCode = true; error = e.message } else error = e.message }
                catch (e: Exception) { error = humanError(e) }
                finally { busy = false }
            }
        }
        Text("Если ключа нет, войдите по коду на почту — если она подтверждена в профиле.", color = LocalCipher.current.muted, fontSize = 12.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp))
    }
    result?.let { r ->
        SecretDialog("Новый ключ восстановления", "Пароль изменён, остальные сеансы завершены. Старый ключ больше не действует — сохраните новый в надёжном месте.", r.optString("recoveryKey")) {
            result = null; repo.signedInWith(r)
        }
    }
}
