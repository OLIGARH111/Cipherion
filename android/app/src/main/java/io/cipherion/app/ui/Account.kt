package io.cipherion.app.ui

import android.content.Intent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.EmailChallenge
import io.cipherion.app.data.User
import io.cipherion.app.data.achievements
import io.cipherion.app.data.callLink
import io.cipherion.app.data.changePassword
import io.cipherion.app.data.cloudPasswordEnabled
import io.cipherion.app.data.emailStart
import io.cipherion.app.data.growth
import io.cipherion.app.data.newRecoveryKey
import io.cipherion.app.data.recoveryKeyStatus
import io.cipherion.app.data.resetInvite
import io.cipherion.app.data.securityApproval
import io.cipherion.app.data.setCloudPassword
import io.cipherion.app.data.twoFactorConfirm
import io.cipherion.app.data.twoFactorDisable
import io.cipherion.app.data.twoFactorSetup
import io.cipherion.app.data.twoFactorStatus
import kotlinx.coroutines.launch
import org.json.JSONObject

// ---------- аккаунты (accounts.js) ----------

@Composable
fun AccountsSwitcherPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<Pair<User, Int>>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    suspend fun load() {
        runCatching { repo.accountsList() }.onSuccess { a ->
            list = (0 until a.length()).mapNotNull { a.optJSONObject(it) }.mapNotNull { o -> User.parse(o.optJSONObject("user"))?.let { it to o.optInt("unread") } }
        }.onFailure { error = humanError(it) }
    }
    LaunchedEffect(Unit) { load() }
    SettingsPageFrame("Аккаунты", onClose) {
        val l = list ?: run { LoadingBox(error) { error = null; scope.launch { load() } }; return@SettingsPageFrame }
        Caption("На этом телефоне")
        Group {
            l.forEach { (u, unread) ->
                val current = u.id == repo.me?.id
                Row(Modifier.fillMaxWidth().clickable(enabled = !current) {
                    scope.act(context) { repo.switchAccount(u.id); onClose() }
                }.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(u.name, u.avatar, 46.dp)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(u.name, color = c.text, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                        Text(u.username?.let { "@$it" } ?: "", color = c.muted, fontSize = 12.sp)
                    }
                    if (current) Icon(Icons.Filled.Check, null, tint = c.accent)
                    else if (unread > 0) Text(unread.toString(), color = c.badgeText, fontSize = 12.sp, modifier = Modifier.clip(RoundedCornerShape(50)).background(c.accent).padding(horizontal = 8.dp, vertical = 2.dp))
                }
            }
        }
        PrimaryButton("Добавить аккаунт") { repo.beginAddAccount() }
        Hint("Можно держать сразу несколько аккаунтов и переключаться между ними в одно касание. Ключи шифрования у каждого аккаунта свои.")
    }
}

// ---------- безопасность (security.js, recovery.js, email-auth.js) ----------

@Composable
fun SecurityPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<JSONObject?>(null) }
    var keyInfo by remember { mutableStateOf<JSONObject?>(null) }
    var cloud by remember { mutableStateOf<Boolean?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var dialog by remember { mutableStateOf<String?>(null) }
    var secret by remember { mutableStateOf<Pair<String, String>?>(null) }
    var page by remember { mutableStateOf<String?>(null) }
    suspend fun load() {
        runCatching { status = repo.twoFactorStatus(); keyInfo = repo.recoveryKeyStatus(); cloud = repo.cloudPasswordEnabled() }.onFailure { error = humanError(it) }
    }
    LaunchedEffect(Unit) { load() }
    if (page == "passcode") { PasscodePage { page = null }; return }
    if (page == "passkeys") { PasskeysPage { page = null }; return }
    SettingsPageFrame("Безопасность", onClose) {
        val s = status ?: run { LoadingBox(error) { error = null; scope.launch { load() } }; return@SettingsPageFrame }
        val passwordAccount = keyInfo?.optBoolean("passwordAccount") == true
        Caption("Вход")
        Group {
            if (passwordAccount) {
                NavRow("Сменить пароль") { dialog = "password" }
                NavRow("Ключ восстановления", value = if (keyInfo?.optLong("created", 0L)?.let { it > 0 } == true) "создан" else "нет") { dialog = "key" }
            }
            NavRow("Облачный пароль", value = if (cloud == true) "включён" else "выключен", detail = "Нужен при входе по коду из письма на новом устройстве") { dialog = "cloud" }
            NavRow("Ключи доступа", detail = "Вход по отпечатку или PIN телефона") { page = "passkeys" }
        }
        Caption("Двухэтапная проверка")
        Group {
            NavRow(if (s.optBoolean("enabled")) "Выключить 2FA" else "Включить 2FA", value = if (s.optBoolean("enabled")) "включена · резервных кодов: ${s.optInt("recoveryRemaining")}" else "выключена") {
                dialog = if (s.optBoolean("enabled")) "2fa-off" else "2fa-on"
            }
        }
        Hint("Коды 2FA создаёт приложение-аутентификатор (Google Authenticator, Aegis и т. п.).")
        Caption("Этот телефон")
        Group { NavRow("Код-пароль", value = if (Passcode.enabled(context)) "включён" else "выключен") { page = "passcode" } }
    }

    when (val d = dialog) {
        null -> {}
        "password", "key" -> {
            var current by remember { mutableStateOf("") }
            var next by remember { mutableStateOf("") }
            AlertDialog(onDismissRequest = { dialog = null }, containerColor = MenuBg,
                title = { Text(if (d == "password") "Сменить пароль" else "Новый ключ восстановления", color = c.text) },
                text = {
                    Column {
                        if (d == "key") Text("Старый ключ перестанет действовать.", color = c.muted, fontSize = 13.sp)
                        InputField("Текущий пароль", current, { current = it })
                        if (d == "password") InputField("Новый пароль (от 10 символов)", next, { next = it })
                        if (d == "password") Text("Остальные сеансы будут завершены.", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
                    }
                },
                confirmButton = {
                    TextButton({
                        scope.act(context) {
                            if (d == "password") { repo.changePassword(current, next); toastText(context, "Пароль изменён") }
                            else secret = "Ключ восстановления" to repo.newRecoveryKey(current)
                            dialog = null; load()
                        }
                    }, enabled = current.isNotEmpty() && (d == "key" || next.length >= 10)) { Text("Готово", color = c.accent) }
                },
                dismissButton = { TextButton({ dialog = null }) { Text("Отмена", color = c.muted) } })
        }
        "cloud" -> {
            var current by remember { mutableStateOf("") }
            var next by remember { mutableStateOf("") }
            AlertDialog(onDismissRequest = { dialog = null }, containerColor = MenuBg, title = { Text("Облачный пароль", color = c.text) },
                text = {
                    Column {
                        if (cloud == true) InputField("Текущий облачный пароль", current, { current = it })
                        InputField(if (cloud == true) "Новый (пусто — выключить)" else "Новый облачный пароль (от 6 символов)", next, { next = it })
                    }
                },
                confirmButton = {
                    TextButton({ scope.act(context, "Сохранено") { repo.setCloudPassword(current.ifEmpty { null }, next.ifEmpty { null }); dialog = null; load() } },
                        enabled = next.length >= 6 || (cloud == true && next.isEmpty() && current.isNotEmpty())) { Text("Сохранить", color = c.accent) }
                },
                dismissButton = { TextButton({ dialog = null }) { Text("Отмена", color = c.muted) } })
        }
        "2fa-on", "2fa-off" -> TwoFactorDialog(enable = d == "2fa-on", passwordAccount = status?.optBoolean("passwordRequired") == true, onDone = { codes ->
            dialog = null; codes?.let { secret = "Резервные коды" to it }; scope.launch { load() }
        })
    }
    secret?.let { (title, value) ->
        AlertDialog(onDismissRequest = {}, containerColor = MenuBg, title = { Text(title, color = c.text) },
            text = { Text(value, color = c.text, fontFamily = FontFamily.Monospace, modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(c.text.copy(alpha = .06f)).padding(12.dp)) },
            confirmButton = { TextButton({ copyText(context, value, title) }) { Text("Копировать", color = c.accent) } },
            dismissButton = { TextButton({ secret = null }) { Text("Сохранил(а)", color = c.accent) } })
    }
}

/** Включение и выключение 2FA: подтверждение паролем или кодом из письма, затем код из аутентификатора. */
@Composable
private fun TwoFactorDialog(enable: Boolean, passwordAccount: Boolean, onDone: (String?) -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var password by remember { mutableStateOf("") }
    var challenge by remember { mutableStateOf<EmailChallenge?>(null) }
    var emailCode by remember { mutableStateOf("") }
    var auth by remember { mutableStateOf<JSONObject?>(null) }
    var setup by remember { mutableStateOf<JSONObject?>(null) }
    var code by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = { onDone(null) }, containerColor = MenuBg, title = { Text(if (enable) "Включить 2FA" else "Выключить 2FA", color = c.text) },
        text = {
            Column {
                val a = auth
                when {
                    a == null && passwordAccount -> InputField("Текущий пароль", password, { password = it })
                    a == null && challenge == null -> Text("Подтвердите действие кодом, который придёт на почту аккаунта.", color = c.muted)
                    a == null -> InputField("Код из письма", emailCode, { emailCode = it.filter(Char::isDigit).take(6) })
                    enable && setup != null -> {
                        val st = setup!!
                        Text("Добавьте ключ в приложение-аутентификатор или отсканируйте QR-код, затем введите 6-значный код.", color = c.muted, fontSize = 13.sp)
                        Image(remember(st) { qrBitmap(st.optString("uri")) }, null, modifier = Modifier.padding(top = 8.dp).size(180.dp).align(Alignment.CenterHorizontally))
                        Text(st.optString("secret"), color = c.text, fontFamily = FontFamily.Monospace, fontSize = 13.sp, modifier = Modifier.clickable { copyText(context, st.optString("secret"), "2FA") })
                        InputField("Код из приложения", code, { code = it.filter(Char::isDigit).take(6) })
                    }
                    else -> InputField("Код 2FA или резервный код", code, { code = it.trim() })
                }
            }
        },
        confirmButton = {
            TextButton({
                scope.act(context) {
                    val a = auth
                    when {
                        a == null && passwordAccount -> { val x = JSONObject().put("password", password); if (enable) setup = repo.twoFactorSetup(x); auth = x }
                        a == null && challenge == null -> challenge = repo.emailStart("security", "")
                        a == null -> { val x = JSONObject().put("approvalToken", repo.securityApproval(challenge!!, emailCode)); if (enable) setup = repo.twoFactorSetup(x); auth = x }
                        enable -> { val r = repo.twoFactorConfirm(a, code); val codes = r.optJSONArray("codes"); onDone(codes?.let { arr -> (0 until arr.length()).joinToString("\n") { arr.optString(it) } }) }
                        else -> { repo.twoFactorDisable(a, code); toastText(context, "2FA выключена"); onDone(null) }
                    }
                }
            }) { Text(if (auth == null && !passwordAccount && challenge == null) "Отправить код" else "Далее", color = c.accent) }
        },
        dismissButton = { TextButton({ onDone(null) }) { Text("Отмена", color = c.muted) } })
}

// ---------- приглашения и достижения (growth.js) ----------

@Composable
fun GrowthPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var badges by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    suspend fun load() { runCatching { data = repo.growth(); badges = runCatching { repo.achievements() }.getOrDefault(emptyList()) }.onFailure { error = humanError(it) } }
    LaunchedEffect(Unit) { load() }
    fun share(text: String) = context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Поделиться"))
    SettingsPageFrame("Пригласить друзей", onClose) {
        val d = data ?: run { LoadingBox(error) { error = null; scope.launch { load() } }; return@SettingsPageFrame }
        Column(Modifier.padding(top = 8.dp).fillMaxWidth().glass(RoundedCornerShape(20.dp), c).padding(18.dp)) {
            Text("Ваша ссылка", color = c.muted, fontSize = 12.sp)
            Text(d.optString("link"), color = c.text, fontSize = 15.sp, fontFamily = FontFamily.Monospace, modifier = Modifier.padding(top = 4.dp))
            Row(Modifier.padding(top = 10.dp)) {
                Chip("Поделиться") { share("Присоединяйся ко мне в Cipherion: " + d.optString("link")) }
                Spacer(Modifier.size(8.dp))
                Chip("Копировать") { copyText(context, d.optString("link"), "Приглашение") }
                Spacer(Modifier.size(8.dp))
                Chip("Новая ссылка") { scope.act(context, "Старая ссылка больше не работает") { repo.resetInvite(); load() } }
            }
            Text("Активных друзей: ${d.optInt("active")}", color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 14.dp))
            d.optJSONObject("next")?.let { n -> Text("До награды «${n.optString("title")}» — ещё ${n.optInt("left")}", color = c.accent, fontSize = 13.sp) }
            d.optJSONObject("rule")?.let { r -> Text("Друг засчитывается, когда напишет ${r.optInt("messages")} сообщений и аккаунту исполнится ${r.optInt("hours")} ч.", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp)) }
        }
        Caption("Награды")
        Group {
            val ms = d.optJSONArray("milestones")
            for (i in 0 until (ms?.length() ?: 0)) {
                val m = ms!!.optJSONObject(i)
                Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(if (m.optBoolean("reached")) "✅" else "🎁", fontSize = 22.sp)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(m.optString("title"), color = c.text, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text("Друзей: ${m.optInt("friends")} · ${m.optString("detail")}", color = c.muted, fontSize = 12.sp)
                    }
                }
            }
        }
        val friends = d.optJSONArray("friends")
        if ((friends?.length() ?: 0) > 0) {
            Caption("Приглашённые")
            Group {
                for (i in 0 until friends!!.length()) {
                    val f = friends.optJSONObject(i)
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Avatar(f.optString("name"), null, 34.dp)
                        Text(f.optString("name"), color = c.text, fontSize = 14.sp, modifier = Modifier.weight(1f).padding(start = 10.dp))
                        Text(if (f.optBoolean("active")) "активен" else "ждём активности", color = if (f.optBoolean("active")) c.accent else c.muted, fontSize = 12.sp)
                    }
                }
            }
        }
        Caption("Ссылка на звонок")
        Group {
            val link = d.optString("callLink").takeUnless { it.isBlank() || it == "null" }
            NavRow(if (link == null) "Создать ссылку на звонок" else "Поделиться ссылкой на звонок", detail = link ?: "Гости без аккаунта смогут позвонить вам по ссылке") {
                if (link == null) scope.act(context) { repo.callLink(true); load() } else share(link)
            }
            if (link != null) NavRow("Отключить ссылку", danger = true) { scope.act(context) { repo.callLink(false); load() } }
        }
        if (badges.isNotEmpty()) {
            Caption("Достижения")
            Group {
                badges.forEach { b ->
                    Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(b.optString("icon"), fontSize = 24.sp, modifier = Modifier.then(if (b.optBoolean("earned")) Modifier else Modifier.background(c.bg)))
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(b.optString("title"), color = if (b.optBoolean("earned")) c.text else c.muted, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                            Text(b.optString("detail"), color = c.muted, fontSize = 12.sp)
                        }
                        if (b.optBoolean("earned")) Icon(Icons.Filled.Check, null, tint = c.accent)
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Suppress("unused") private val keepBox: @Composable () -> Unit = { Box {} }
