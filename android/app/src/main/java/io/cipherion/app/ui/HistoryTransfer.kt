package io.cipherion.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.ApiException
import io.cipherion.app.data.HistoryStatus
import io.cipherion.app.data.TransferReceiver
import io.cipherion.app.data.cancelTransfer
import io.cipherion.app.data.historyStatus
import io.cipherion.app.data.normalizeTransferCode
import io.cipherion.app.data.parseTransferLink
import io.cipherion.app.data.pollTransfer
import io.cipherion.app.data.removeHistoryBackup
import io.cipherion.app.data.restoreHistoryBackup
import io.cipherion.app.data.saveHistoryBackup
import io.cipherion.app.data.sendTransfer
import io.cipherion.app.data.startHistoryHere
import io.cipherion.app.data.transferReceiver
import io.cipherion.app.data.transferTarget
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** «Перенос истории» (public/key-transfer.js): старые зашифрованные сообщения на новом устройстве. */
@Composable
fun HistoryTransferPage(onClose: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<HistoryStatus?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var dialog by remember { mutableStateOf<String?>(null) }
    var progress by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(tick) { runCatching { repo.historyStatus() }.onSuccess { status = it; error = null }.onFailure { error = humanError(it) } }
    SettingsPageFrame("Перенос истории", onClose) {
        val s = status
        if (s == null) { LoadingBox(error) { tick++ }; return@SettingsPageFrame }
        Spacer(Modifier.height(8.dp))
        Group {
            Column(Modifier.padding(16.dp)) {
                Text(if (s.ready) "🛡 Ключ истории есть на этом устройстве" else "🔒 На этом устройстве нет ключа истории", color = c.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text(if (s.ready) "Это устройство может передать старую переписку на новое." else "Сообщения, отправленные до входа на этом устройстве, не открываются, пока вы не перенесёте ключ с другого устройства.",
                    color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
            }
        }
        if (s.ready) {
            Group {
                NavRow("Передать на новое устройство") { dialog = "send" }
                RowDivider()
                NavRow(if (s.backup) "Изменить пароль резервной копии" else "Резервная копия с паролем") { dialog = "backup" }
                if (s.backup) { RowDivider(); NavRow("Удалить резервную копию", danger = true) { confirm = "backup-off" } }
                RowDivider()
                NavRow("Подготовить историю для переноса", progress) {
                    scope.launch { progress = "…"; runCatching { repo.prepareHistory { n -> progress = "Обработано сообщений: $n" } }; progress = "Готово" }
                }
            }
        } else {
            Group {
                NavRow("Получить с другого устройства") { dialog = "receive" }
                if (s.backup) { RowDivider(); NavRow("Восстановить из резервной копии") { dialog = "restore" } }
                if (s.keyId == null) { RowDivider(); NavRow("Создать ключ на этом устройстве") { confirm = "start" } }
                RowDivider()
                NavRow("Я потерял все старые устройства", danger = true) { confirm = "reset" }
            }
        }
        Hint("Ключ истории передаётся только между вашими устройствами в зашифрованном виде. Сервер хранит копию лишь в резервной копии, закрытой вашим паролем; без пароля её не открыть ни нам, ни кому-то ещё.")
    }
    val done: () -> Unit = { dialog = null; tick++ }
    when (dialog) {
        "receive" -> ReceiveHistoryDialog(done)
        "send" -> SendHistoryDialog(done)
        "backup" -> PasswordDialog("Резервная копия ключей", "Ключ истории будет зашифрован этим паролем и сохранён на сервере. На новом устройстве достаточно ввести пароль. Восстановить забытый пароль нельзя.", true, { dialog = null }) { p ->
            repo.saveHistoryBackup(p); toastText(context, "Резервная копия сохранена"); done(); scope.launch { runCatching { repo.prepareHistory {} } }
        }
        "restore" -> PasswordDialog("Восстановить историю", null, false, { dialog = null }) { p -> repo.restoreHistoryBackup(p); toastText(context, "История восстановлена"); done() }
    }
    confirm?.let { what ->
        AlertDialog(onDismissRequest = { confirm = null }, containerColor = MenuBg,
            title = { Text(when (what) { "start" -> "Создать ключ истории здесь?"; "reset" -> "Начать новый ключ истории?"; else -> "Удалить резервную копию?" }, color = c.text) },
            text = { Text(when (what) {
                "start" -> "Если вы входили раньше с другого устройства, его старые сообщения нужно будет перенести сюда с него."
                "reset" -> "Старые сообщения останутся нечитаемыми на новых устройствах, а резервная копия будет удалена."
                else -> "Восстановить историю по паролю станет нельзя."
            }, color = c.muted) },
            confirmButton = { TextButton({ confirm = null; scope.act(context, "Готово") { when (what) { "start" -> repo.startHistoryHere(false); "reset" -> repo.startHistoryHere(true); else -> repo.removeHistoryBackup() }; tick++ } }) {
                Text("Продолжить", color = if (what == "start") c.accent else c.danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text("Отмена", color = c.muted) } })
    }
}

@Composable
private fun PasswordDialog(title: String, note: String?, twice: Boolean, onDismiss: () -> Unit, onSubmit: suspend (String) -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var p1 by remember { mutableStateOf("") }
    var p2 by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    AlertDialog(onDismissRequest = { if (!busy) onDismiss() }, containerColor = MenuBg,
        title = { Text(title, color = c.text) },
        text = {
            Column {
                note?.let { Text(it, color = c.muted, fontSize = 13.sp) }
                Field(p1, { p1 = it }, if (twice) "Пароль (не короче 8 символов)" else "Пароль резервной копии", password = true)
                if (twice) Field(p2, { p2 = it }, "Повторите пароль", password = true)
                if (busy) Text("Шифрование… это может занять несколько секунд", color = c.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
            }
        },
        confirmButton = {
            TextButton({
                if (twice && p1 != p2) { toastText(context, "Пароли не совпадают"); return@TextButton }
                busy = true
                scope.launch { runCatching { onSubmit(p1) }.onFailure { toastText(context, humanError(it)) }; busy = false }
            }, enabled = !busy && p1.isNotEmpty()) { Text(if (twice) "Сохранить" else "Восстановить", color = c.accent) }
        },
        dismissButton = { TextButton(onDismiss, enabled = !busy) { Text("Отмена", color = c.muted) } })
}

@Composable
private fun ReceiveHistoryDialog(onDone: () -> Unit) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    var r by remember { mutableStateOf<TransferReceiver?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var finished by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        val rec = runCatching { repo.transferReceiver() }.getOrElse { error = humanError(it); return@LaunchedEffect }
        r = rec
        while (true) {
            delay(2000)
            val got = runCatching { repo.pollTransfer(rec) }
            if (got.getOrNull() == true) { finished = true; toastText(context, "История перенесена. Старые сообщения открываются."); repo.refreshVisible(); onDone(); break }
            if ((got.exceptionOrNull() as? ApiException)?.status == 404) { toastText(context, "Код устарел. Начните перенос заново."); onDone(); break }
        }
    }
    DisposableEffect(Unit) { onDispose { val code = r?.code; if (code != null && !finished) repo.scope.launch { repo.cancelTransfer(code) } } }
    AlertDialog(onDismissRequest = onDone, containerColor = MenuBg,
        title = { Text("Получить историю", color = c.text) },
        text = {
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                val rec = r
                when {
                    error != null -> Text(error!!, color = c.danger)
                    rec == null -> CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp)
                    else -> {
                        Image(remember(rec.link) { qrBitmap(rec.link) }, "QR-код переноса истории", filterQuality = FilterQuality.None, modifier = Modifier.size(220.dp))
                        Text("1. Откройте Cipherion на устройстве, где старая переписка читается.\n2. Настройки → Устройства → Перенос истории → Передать на новое устройство, и сканируйте код.",
                            color = c.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp))
                        Text("Код для ручного ввода: " + rec.code.take(4) + "-" + rec.code.drop(4), color = c.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp))
                        Text("Проверочные цифры: " + rec.fingerprint, color = c.muted, fontSize = 13.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
        },
        confirmButton = { TextButton(onDone) { Text("Закрыть", color = c.muted) } })
}

internal var pendingTransfer by mutableStateOf<Pair<String, String>?>(null)

/** Открыта ссылка с QR-кода переноса: передать ключ истории с этого телефона. */
@Composable
fun TransferLinkDialog(link: Pair<String, String>, onDone: () -> Unit) = SendHistoryDialog(onDone, link)

@Composable
private fun SendHistoryDialog(onDone: () -> Unit, initial: Pair<String, String>? = null) {
    val c = LocalCipher.current
    val context = LocalContext.current
    val repo = CipherionApp.repo
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var target by remember { mutableStateOf<Triple<String, String, Boolean>?>(null) } // pub, digits, scanned
    var busy by remember { mutableStateOf(false) }
    fun lookup(c0: String, urlKey: String?) {
        busy = true
        scope.launch {
            runCatching { repo.transferTarget(c0, urlKey) }.onSuccess { (pub, digits) -> code = c0; target = Triple(pub, digits, urlKey != null) }.onFailure { toastText(context, humanError(it)) }
            busy = false
        }
    }
    val scan = rememberQrScanner { text ->
        val hit = text?.let { parseTransferLink(it) }
        if (hit == null) toastText(context, "QR-код переноса не найден на снимке") else lookup(hit.first, hit.second)
    }
    LaunchedEffect(initial) { initial?.let { lookup(it.first, it.second) } }
    val t = target
    AlertDialog(onDismissRequest = { if (!busy) onDone() }, containerColor = MenuBg,
        title = { Text(if (t == null) "Передать историю" else "Передать историю?", color = c.text) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (t == null) {
                    Text("На новом устройстве откройте Настройки → Устройства → Перенос истории → Получить с другого устройства.", color = c.muted, fontSize = 13.sp)
                    TextButton(scan) { Text("📷 Сканировать QR-код", color = c.accent) }
                    InputField("Или введите код", code, { if (it.length <= 9) code = it.uppercase() }, "ABCD-2345")
                } else {
                    Text("Передавайте ключ только своему устройству. С ним можно прочитать всю вашу зашифрованную переписку.", color = c.danger, fontSize = 13.sp)
                    if (!t.third) Text("Проверочные цифры на новом устройстве должны быть: " + t.second, color = c.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        },
        confirmButton = {
            TextButton({
                if (t == null) lookup(code, null)
                else { busy = true; scope.launch { runCatching { repo.sendTransfer(code, t.first) }.onSuccess {
                    toastText(context, "Ключ передан. Готовим историю…"); CipherionApp.repo.scope.launch { runCatching { repo.prepareHistory {} } }; onDone()
                }.onFailure { toastText(context, humanError(it)) }; busy = false } }
            }, enabled = !busy && (t != null || normalizeTransferCode(code).length == 8)) { Text(if (t == null) "Продолжить" else "Передать ключ", color = c.accent) }
        },
        dismissButton = { TextButton(onDone, enabled = !busy) { Text("Отмена", color = c.muted) } })
}
