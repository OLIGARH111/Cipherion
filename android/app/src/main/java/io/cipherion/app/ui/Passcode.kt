package io.cipherion.app.ui

import android.content.Context
import android.util.Base64
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * Код-пароль как public/passcode.js: приложение просит код при запуске и после N минут в фоне.
 * Код не покидает телефон — хранится только хэш PBKDF2-SHA256 (210 000 итераций) с солью.
 * Это защита от того, кто взял разблокированный телефон, а не замена блокировки экрана.
 */
object Passcode {
    val Timeouts = listOf(1 to "1 минута", 5 to "5 минут", 15 to "15 минут", 60 to "1 час", 300 to "5 часов")
    private const val ITER = 210_000
    private fun prefs(context: Context) = context.getSharedPreferences("passcode", Context.MODE_PRIVATE)

    var locked by mutableStateOf(false)
    private var hiddenAt = 0L

    fun enabled(context: Context) = prefs(context).contains("hash")
    fun minutes(context: Context) = prefs(context).getInt("minutes", 5)
    fun setMinutes(context: Context, m: Int) = prefs(context).edit().putInt("minutes", m).apply()

    private fun hash(code: String, salt: ByteArray): String {
        val spec = PBEKeySpec(code.toCharArray(), salt, ITER, 256)
        return Base64.encodeToString(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded, Base64.NO_WRAP)
    }

    suspend fun set(context: Context, code: String) = withContext(Dispatchers.Default) {
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        prefs(context).edit().putString("salt", Base64.encodeToString(salt, Base64.NO_WRAP)).putString("hash", hash(code, salt)).apply()
    }

    fun clear(context: Context) { prefs(context).edit().remove("hash").remove("salt").apply(); locked = false }

    suspend fun check(context: Context, code: String): Boolean = withContext(Dispatchers.Default) {
        val p = prefs(context)
        val salt = Base64.decode(p.getString("salt", "") ?: "", Base64.NO_WRAP)
        val stored = p.getString("hash", null) ?: return@withContext true
        MessageDigest.isEqual(hash(code, salt).toByteArray(), stored.toByteArray())
    }

    /** Вызывается при запуске процесса. */
    fun onLaunch(context: Context) { if (enabled(context)) locked = true }
    fun onBackground() { hiddenAt = System.currentTimeMillis() }
    fun onForeground(context: Context) {
        if (enabled(context) && hiddenAt > 0 && System.currentTimeMillis() - hiddenAt >= minutes(context) * 60_000L) locked = true
    }
}

@Composable
fun PasscodeLock() {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var attempts by remember { mutableStateOf(0) }
    var blockedUntil by remember { mutableStateOf(0L) }
    var forgot by remember { mutableStateOf(false) }
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    LaunchedEffect(blockedUntil) { while (System.currentTimeMillis() < blockedUntil) { now = System.currentTimeMillis(); delay(500) }; now = System.currentTimeMillis() }
    BackHandler { (context as? android.app.Activity)?.moveTaskToBack(true) }
    fun submit(full: String) = scope.launch {
        if (Passcode.check(context, full)) { Passcode.locked = false; return@launch }
        attempts++; code = ""
        if (attempts % 5 == 0) { blockedUntil = System.currentTimeMillis() + 30_000L * (attempts / 5); error = "Слишком много попыток" } else error = "Неверный код"
    }
    Column(Modifier.fillMaxSize().ambient(c).clickable(enabled = false) {}, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Text("🔒", fontSize = 48.sp)
        Text("Введите код-пароль", color = c.text, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 12.dp))
        Row(Modifier.padding(top = 22.dp, bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            repeat(4) { i -> Box(Modifier.size(14.dp).clip(CircleShape).background(if (i < code.length) c.accent else c.text.copy(alpha = .15f))) }
        }
        val wait = ((blockedUntil - now) / 1000).coerceAtLeast(0)
        Text(if (wait > 0) "Повторите через $wait с" else error ?: " ", color = c.danger, fontSize = 14.sp, modifier = Modifier.height(22.dp))
        Spacer(Modifier.height(16.dp))
        val keys = listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫")
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            keys.chunked(3).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(22.dp)) {
                    row.forEach { k ->
                        Box(Modifier.size(72.dp).clip(CircleShape).then(if (k.isEmpty()) Modifier else Modifier.background(c.text.copy(alpha = .07f)).border(1.dp, c.line, CircleShape)
                            .clickable(enabled = wait == 0L) {
                                if (k == "⌫") code = code.dropLast(1)
                                else if (code.length < 4) { code += k; error = null; if (code.length == 4) submit(code) }
                            }), contentAlignment = Alignment.Center) { Text(k, color = c.text, fontSize = 26.sp) }
                    }
                }
            }
        }
        Text("Забыли код?", color = c.accent, fontSize = 14.sp, modifier = Modifier.padding(top = 24.dp).clickable { forgot = true }.padding(8.dp))
    }
    if (forgot) androidx.compose.material3.AlertDialog(onDismissRequest = { forgot = false }, containerColor = MenuBg,
        title = { Text("Сбросить код-пароль?", color = c.text) },
        text = { Text("Чтобы снять код, нужно выйти из аккаунта на этом телефоне. Сообщения останутся на сервере, ключи шифрования этого устройства — на телефоне.", color = c.muted) },
        confirmButton = { androidx.compose.material3.TextButton({ forgot = false; scope.launch { Passcode.clear(context); CipherionApp.repo.signOut() } }) { Text("Выйти", color = c.danger) } },
        dismissButton = { androidx.compose.material3.TextButton({ forgot = false }) { Text("Отмена", color = c.muted) } })
}

/** Раздел настроек «Код-пароль». */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PasscodePage(onClose: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var enabled by remember { mutableStateOf(Passcode.enabled(context)) }
    var minutes by remember { mutableStateOf(Passcode.minutes(context)) }
    var first by remember { mutableStateOf("") }
    var second by remember { mutableStateOf("") }
    SettingsPageFrame("Код-пароль", onClose) {
        Spacer(Modifier.height(8.dp))
        if (!enabled) {
            Group {
                Column(Modifier.padding(horizontal = 14.dp, vertical = 6.dp)) {
                    InputField("Новый код (4 цифры)", first, { first = it.filter(Char::isDigit).take(4) })
                    InputField("Повторите код", second, { second = it.filter(Char::isDigit).take(4) })
                }
            }
            PrimaryButton("Включить", enabled = first.length == 4 && first == second) {
                scope.launch { Passcode.set(context, first); enabled = true; first = ""; second = ""; toastText(context, "Код-пароль включён") }
            }
            Hint("Приложение попросит код при запуске и после выбранного времени в фоне. Код хранится только на этом телефоне.")
        } else {
            Caption("Автоблокировка")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Passcode.Timeouts.forEach { (m, label) -> Chip(label, minutes == m) { minutes = m; Passcode.setMinutes(context, m) } }
            }
            Group { NavRow("Заблокировать сейчас") { Passcode.locked = true } }
            PrimaryButton("Выключить код-пароль", danger = true) { Passcode.clear(context); enabled = false }
        }
    }
}
