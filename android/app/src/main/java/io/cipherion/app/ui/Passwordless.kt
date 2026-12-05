package io.cipherion.app.ui

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import androidx.credentials.exceptions.domerrors.InvalidStateError
import androidx.credentials.exceptions.publickeycredential.CreatePublicKeyCredentialDomException
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.ApiException
import io.cipherion.app.data.Repository
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/*
 * Вход без пароля, как на сайте (public/passwordless.js): QR-код, который подтверждают на телефоне,
 * где вы уже вошли, и ключи доступа (passkeys) через Android Credential Manager.
 */

/** QR-код (уровень коррекции M, как qr.js на сайте) — чёрное на белом, с полем в 4 модуля. */
fun qrBitmap(text: String): ImageBitmap {
    val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.MARGIN to 4))
    val bmp = Bitmap.createBitmap(m.width, m.height, Bitmap.Config.ARGB_8888)
    for (y in 0 until m.height) for (x in 0 until m.width) bmp.setPixel(x, y, if (m[x, y]) android.graphics.Color.BLACK else android.graphics.Color.WHITE)
    return bmp.asImageBitmap()
}

/** Окно «Вход по QR-коду»: код обновляется сам, когда устаревает; вход завершается после подтверждения. */
@Composable
fun QrLoginDialog(onDismiss: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    var ticket by remember { mutableStateOf<Repository.QrTicket?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var round by remember { mutableIntStateOf(0) }
    LaunchedEffect(round) {
        ticket = null; error = null
        val t = runCatching { repo.qrLoginStart() }.getOrElse { error = humanError(it); return@LaunchedEffect }
        ticket = t
        while (true) {
            delay(2000)
            val state = try { repo.qrLoginStatus(t.secret) } catch (e: ApiException) { if (e.status == 404) "expired" else continue } catch (e: Exception) { continue }
            when (state) {
                "approved" -> { onDismiss(); return@LaunchedEffect }
                "expired" -> { round++; return@LaunchedEffect }
            }
        }
    }
    AlertDialog(onDismissRequest = onDismiss, containerColor = MenuBg,
        title = { Text("Вход по QR-коду", color = c.text) },
        text = {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                val t = ticket
                Box(Modifier.size(220.dp).clip(RoundedCornerShape(16.dp)).background(Color.White), contentAlignment = Alignment.Center) {
                    when {
                        t != null -> Image(remember(t.link) { qrBitmap(t.link) }, "QR-код для входа", filterQuality = FilterQuality.None, modifier = Modifier.size(220.dp))
                        error != null -> Text(error ?: "", color = Color(0xFFB3261E), textAlign = TextAlign.Center, modifier = Modifier.padding(16.dp))
                        else -> CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp)
                    }
                }
                if (t != null) Text("Код для ручного ввода: " + t.code.take(4) + "-" + t.code.drop(4), color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 12.dp))
                Spacer(Modifier.height(10.dp))
                listOf("1. Откройте Cipherion на телефоне или компьютере, где вы уже вошли.",
                    "2. Наведите камеру на код или откройте Настройки → Устройства → Подключить устройство и введите код.",
                    "3. Подтвердите вход — это окно закроется само.").forEach {
                    Text(it, color = c.muted, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.fillMaxWidth().padding(top = 4.dp))
                }
                Text("Сообщения, зашифрованные до входа, на новом телефоне не откроются — как при обычном входе в приложение.", color = c.muted, fontSize = 12.sp, lineHeight = 16.sp, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
            }
        },
        confirmButton = { if (error != null) TextButton({ round++ }) { Text("Повторить", color = c.accent) } },
        dismissButton = { TextButton(onDismiss) { Text("Отмена", color = c.muted) } })
}

/** Вход с ключом доступа: options с сервера → системное окно выбора ключа → проверка подписи на сервере. */
suspend fun passkeySignIn(context: Context) {
    val repo = CipherionApp.repo
    val o = repo.passkeyLoginOptions()
    val request = JSONObject().put("challenge", o.getString("challenge")).put("rpId", o.getString("rpId")).put("timeout", o.optLong("timeout", 120000))
        .put("userVerification", "required").put("allowCredentials", JSONArray())
    val result = try {
        CredentialManager.create(context).getCredential(context, GetCredentialRequest(listOf(GetPublicKeyCredentialOption(request.toString()))))
    } catch (e: GetCredentialCancellationException) { throw IllegalStateException("Вход отменён") }
    catch (e: NoCredentialException) { throw IllegalStateException("На этом телефоне нет ключа доступа Cipherion. Создайте его в настройках (Конфиденциальность → Ключи доступа) или войдите иначе.") }
    catch (e: androidx.credentials.exceptions.GetCredentialException) { throw IllegalStateException(passkeyHint(e.message)) }
    val credential = result.credential as? PublicKeyCredential ?: throw IllegalStateException("Не удалось использовать ключ доступа")
    repo.passkeyLogin(credential.authenticationResponseJson)
}

/** Новый ключ доступа для аккаунта (passkeysPage → «Создать ключ доступа»). */
suspend fun passkeyCreate(context: Context) {
    val repo = CipherionApp.repo
    val o = repo.passkeyRegisterOptions()
    val response = try {
        CredentialManager.create(context).createCredential(context, CreatePublicKeyCredentialRequest(o.toString())) as CreatePublicKeyCredentialResponse
    } catch (e: CreateCredentialCancellationException) { throw IllegalStateException("Создание ключа отменено") }
    catch (e: CreatePublicKeyCredentialDomException) { throw IllegalStateException(if (e.domError is InvalidStateError) "Ключ для этого устройства уже есть" else passkeyHint(e.message)) }
    catch (e: androidx.credentials.exceptions.CreateCredentialException) { throw IllegalStateException(passkeyHint(e.message)) }
    repo.passkeyRegister(response.registrationResponseJson, "Android · " + android.os.Build.MODEL)
}

/** Частая причина отказа — сайт не подтвердил приложение (assetlinks.json без ключа подписи этого APK). */
private fun passkeyHint(message: String?) = "Не удалось использовать ключ доступа. " +
    (if (message?.contains("asset", true) == true || message?.contains("RP ID", true) == true || message?.contains("domain", true) == true)
        "Сервер Cipherion не подтвердил это приложение: администратору нужно указать ключ подписи APK в ANDROID_CERT_SHA256." else message.orEmpty())

/** Телефон, где вы уже вошли, подключает новое устройство по коду с его экрана (approveDevice). */
@Composable
fun ApproveDeviceDialog(onDismiss: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var info by remember { mutableStateOf<JSONObject?>(null) }
    var busy by remember { mutableStateOf(false) }
    val normal = code.uppercase().filter { it.isLetterOrDigit() }.takeIf { it.length == 8 }
    AlertDialog(onDismissRequest = onDismiss, containerColor = MenuBg,
        title = { Text(if (info == null) "Подключить устройство" else "Подключить устройство?", color = c.text) },
        text = {
            val i = info
            if (i == null) Column {
                Text("На новом устройстве нажмите «Войти по QR-коду» и введите код с его экрана.", color = c.muted, fontSize = 13.sp)
                InputField("Код с экрана", code, { if (it.length <= 9) code = it.uppercase() }, "ABCD-2345")
            } else Column {
                Text(agentLabel(i.optString("agent")), color = c.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text("Подтверждайте, только если вы сами открыли Cipherion на этом устройстве. Если код вам прислал кто-то другой, это попытка получить доступ к вашему аккаунту.",
                    color = c.danger, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
                Text("История зашифрованных сообщений с телефона не переносится: перенести её можно с сайта.", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
            }
        },
        confirmButton = {
            TextButton({
                val n = normal ?: return@TextButton
                busy = true
                scope.launch {
                    runCatching { if (info == null) info = repo.qrLoginInfo(n) else { repo.qrLoginApprove(n); toastText(context, "Устройство подключено"); onDismiss() } }
                        .onFailure { toastText(context, humanError(it)) }
                    busy = false
                }
            }, enabled = normal != null && !busy) { Text(if (info == null) "Продолжить" else "Подключить", color = c.accent) }
        },
        dismissButton = { TextButton(onDismiss) { Text("Отмена", color = c.muted) } })
}

private fun agentLabel(agent: String): String = when {
    agent.startsWith("Cipherion Android") -> "Cipherion для Android"
    else -> listOfNotNull(
        listOf("Edg" to "Edge", "OPR" to "Opera", "YaBrowser" to "Яндекс Браузер", "Firefox" to "Firefox", "Chrome" to "Chrome", "Safari" to "Safari").firstOrNull { agent.contains(it.first) }?.second,
        listOf("Android" to "Android", "iPhone" to "iPhone", "iPad" to "iPad", "Windows" to "Windows", "Mac OS" to "macOS", "Linux" to "Linux").firstOrNull { agent.contains(it.first) }?.second,
    ).joinToString(" · ").ifEmpty { "Новое устройство" }
}

/** «Ключи доступа» в конфиденциальности: список, создание и удаление. */
@Composable
fun PasskeysPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val repo = CipherionApp.repo
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<JSONArray?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var confirm by remember { mutableStateOf<JSONObject?>(null) }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(tick) { runCatching { repo.passkeys() }.onSuccess { list = it; error = null }.onFailure { error = humanError(it) } }
    SettingsPageFrame("Ключи доступа", onClose) {
        Hint("Ключ доступа (passkey) заменяет пароль: вход подтверждается отпечатком пальца, лицом или блокировкой экрана. Секретная часть ключа хранится только на устройстве и не передаётся на сервер.")
        val l = list
        if (l == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Spacer(Modifier.height(10.dp))
        Group {
            if (l.length() == 0) Hint("Ключей пока нет")
            for (i in 0 until l.length()) {
                val k = l.getJSONObject(i)
                if (i > 0) RowDivider()
                NavRow(k.optString("name"), "Удалить", detail = "Добавлен " + dayLabel(k.optLong("created")) + (if (k.optLong("last_used") > 0) " · вход " + dayLabel(k.optLong("last_used")) else "")) { confirm = k }
            }
        }
        PrimaryButton(if (busy) "Создание…" else "Создать ключ доступа", enabled = !busy) {
            busy = true
            scope.launch {
                runCatching { passkeyCreate(context) }.onSuccess { toastText(context, "Ключ доступа создан"); tick++ }.onFailure { toastText(context, humanError(it)) }
                busy = false
            }
        }
    }
    confirm?.let { k ->
        AlertDialog(onDismissRequest = { confirm = null }, containerColor = MenuBg,
            title = { Text("Удалить ключ доступа?", color = c.text) },
            text = { Text("Войти с ключом «${k.optString("name")}» больше не получится.", color = c.muted) },
            confirmButton = { TextButton({ confirm = null; scope.launch { runCatching { repo.passkeyDelete(k.optString("id")) }.onFailure { toastText(context, humanError(it)) }; tick++ } }) { Text("Удалить", color = c.danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text("Отмена", color = c.muted) } })
    }
}
