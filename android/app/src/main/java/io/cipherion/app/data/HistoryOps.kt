package io.cipherion.app.data

import io.cipherion.app.crypto.E2E
import io.cipherion.app.crypto.History
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URLEncoder
import java.security.KeyPair

/** Перенос истории (public/key-transfer.js): QR между устройствами и резервная копия с паролем. */
class HistoryStatus(val ready: Boolean, val keyId: String?, val backup: Boolean)

suspend fun Repository.historyStatus(): HistoryStatus {
    val h = historyKey(refresh = true)
    val s = api.obj("/e2e/history")
    return HistoryStatus(h != null, s.optString("keyId").takeIf { it.isNotBlank() && it != "null" }, s.opt("backup") is JSONObject)
}

/** Начать ключ на этом устройстве (reset — все старые устройства потеряны). */
suspend fun Repository.startHistoryHere(reset: Boolean) {
    val dev = ensureDevice() ?: error("Ключи шифрования этого устройства не готовы")
    val key = History.newKey()
    val body = JSONObject().put("keyId", key.keyId).put("device", dev.id).put("force", true)
    if (reset) body.put("reset", true)
    val r = api.obj("/e2e/history", "POST", body)
    if (r.optString("keyId") != key.keyId) error("Ключ истории уже создан на другом устройстве. Перенесите его оттуда.")
    historyStored(key)
}

suspend fun Repository.saveHistoryBackup(password: String) {
    require(password.length >= 8) { "Пароль резервной копии — не короче 8 символов" }
    val h = historyKey() ?: error("На этом устройстве нет ключа истории")
    val b = withContext(Dispatchers.Default) { History.backup(h, password) }
    api.obj("/e2e/history/backup", "PUT", JSONObject().put("keyId", h.keyId)
        .put("backup", JSONObject().put("v", 1).put("salt", b.salt).put("iv", b.iv).put("ct", b.ct).put("iter", b.iter)))
}

suspend fun Repository.restoreHistoryBackup(password: String) {
    val s = api.obj("/e2e/history")
    val b = s.optJSONObject("backup") ?: error("Резервная копия ключей не создана. Включите её на старом устройстве.")
    val key = withContext(Dispatchers.Default) {
        runCatching { History.restore(s.getString("keyId"), History.Backup(b.getString("salt"), b.getString("iv"), b.getString("ct"), b.getInt("iter")), password) }
            .getOrElse { error("Неверный пароль резервной копии") }
    }
    historyStored(key)
}

suspend fun Repository.removeHistoryBackup() { api.obj("/e2e/history/backup", "DELETE", JSONObject()) }

/** Новое устройство: одноразовый ключ и код, который показывается QR-кодом. */
class TransferReceiver(val pair: KeyPair, val pub: String, val code: String) {
    val link get() = io.cipherion.app.BuildConfig.ORIGIN + "/#e2e-transfer=" + code + "&k=" + History.urlKey(pub)
    val fingerprint get() = History.fingerprint(pub)
}

suspend fun Repository.transferReceiver(): TransferReceiver {
    val pair = withContext(Dispatchers.Default) { E2E.generateKeyPair() }
    val pub = E2E.b64(E2E.rawPublic(pair.public))
    val code = api.obj("/e2e/transfer", "POST", JSONObject().put("pub", pub)).getString("code")
    return TransferReceiver(pair, pub, code)
}

/** true — ключ получен и сохранён; false — ещё ждём. Бросает 404, если код устарел. */
suspend fun Repository.pollTransfer(r: TransferReceiver): Boolean {
    val info = api.obj("/e2e/transfer/" + r.code)
    if (!info.optBoolean("ready")) return false
    val p = info.getJSONObject("payload")
    val key = withContext(Dispatchers.Default) { History.accept(r.pair, History.Transfer(p.getString("keyId"), p.getString("eph"), p.getString("iv"), p.getString("ct"))) }
    historyStored(key)
    return true
}

suspend fun Repository.cancelTransfer(code: String) { runCatching { api.obj("/e2e/transfer/$code", "DELETE", JSONObject()) } }

fun normalizeTransferCode(text: String) = text.uppercase().filter { it in 'A'..'Z' || it in '0'..'9' }.take(8)

/** Разбор ссылки из QR-кода: код и ключ устройства. */
fun parseTransferLink(text: String): Pair<String, String>? =
    Regex("e2e-transfer=([A-Z0-9]{8})&k=([A-Za-z0-9_-]+)").find(text)?.let { it.groupValues[1] to it.groupValues[2] }

/** Устройство с ключом: сведения о получателе (ключ и проверочные цифры). */
suspend fun Repository.transferTarget(code: String, urlKey: String?): Pair<String, String> {
    val info = api.obj("/e2e/transfer/" + URLEncoder.encode(normalizeTransferCode(code), "UTF-8"))
    val pub = info.getString("pub")
    if (urlKey != null && History.fromUrlKey(urlKey) != pub) error("Ключ в QR-коде не совпадает с ключом на сервере. Перенос остановлен.")
    return pub to History.fingerprint(pub)
}

suspend fun Repository.sendTransfer(code: String, pub: String) {
    val h = historyKey() ?: error("На этом устройстве нет ключа истории")
    val t = withContext(Dispatchers.Default) { History.wrapFor(h, pub) }
    api.obj("/e2e/transfer/" + normalizeTransferCode(code), "PUT", JSONObject().put("payload",
        JSONObject().put("keyId", t.keyId).put("eph", t.eph).put("iv", t.iv).put("ct", t.ct)))
}
