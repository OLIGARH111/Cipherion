package io.cipherion.app

import io.cipherion.app.crypto.E2E
import io.cipherion.app.crypto.History
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.security.KeyFactory
import java.security.KeyPair
import java.security.spec.PKCS8EncodedKeySpec

/** Совместимость ключа истории с public/e2e.js: векторы делает android/tools/history-vectors.mjs. */
class HistoryCompatTest {
    private fun vector() = JSONObject(javaClass.classLoader!!.getResource("history-web-vector.json").readText())

    @Test
    fun opensWebGrantBackupAndTransfer() {
        val v = vector()
        val raw = E2E.unb64(v.getString("raw"))
        assertEquals(v.getString("keyId"), History.keyId(raw))
        val key = History.Key(v.getString("keyId"), raw)
        val g = v.getJSONObject("grant")
        assertArrayEquals(E2E.unb64(v.getString("contentKey")), History.openGrant(key, v.getString("message"), g.getString("iv"), g.getString("k")))
        val b = v.getJSONObject("backup")
        val restored = History.restore(key.keyId, History.Backup(b.getString("salt"), b.getString("iv"), b.getString("ct"), b.getInt("iter")), v.getString("password"))
        assertArrayEquals(raw, restored.raw)
        assertTrue(runCatching { History.restore(key.keyId, History.Backup(b.getString("salt"), b.getString("iv"), b.getString("ct"), b.getInt("iter")), "wrong") }.isFailure)
        val priv = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(E2E.unb64(v.getString("receiverPkcs8"))))
        val pub = E2E.publicFromRaw(E2E.unb64(v.getString("receiverPub")))
        val t = v.getJSONObject("transfer")
        val moved = History.accept(KeyPair(pub, priv), History.Transfer(t.getString("keyId"), t.getString("eph"), t.getString("iv"), t.getString("ct")))
        assertArrayEquals(raw, moved.raw)
        assertEquals(v.getString("fingerprint"), History.fingerprint(v.getString("receiverPub")))
        assertEquals(v.getString("receiverPub"), History.fromUrlKey(History.urlKey(v.getString("receiverPub"))))
    }

    @Test
    fun nativeVectorForWeb() {
        val key = History.newKey()
        val content = E2E.randomBytes(32)
        val grant = History.grant(key, "msg-0001", content)
        val password = "пароль Ｃipherion 123"
        val backup = History.backup(key, password, 100_000)
        val receiver = E2E.generateKeyPair()
        val pub = E2E.b64(E2E.rawPublic(receiver.public))
        val transfer = History.wrapFor(key, pub)
        assertArrayEquals(key.raw, History.accept(receiver, transfer).raw)
        System.getenv("HISTORY_NATIVE_VECTOR")?.let { path ->
            File(path).writeText(JSONObject()
                .put("raw", E2E.b64(key.raw)).put("keyId", key.keyId).put("contentKey", E2E.b64(content))
                .put("grant", JSONObject().put("iv", grant.iv).put("k", grant.k))
                .put("backup", JSONObject().put("salt", backup.salt).put("iv", backup.iv).put("ct", backup.ct).put("iter", backup.iter))
                .put("receiverPub", pub).put("receiverPkcs8", E2E.b64(receiver.private.encoded)).put("fingerprint", History.fingerprint(pub))
                .put("transfer", JSONObject().put("keyId", transfer.keyId).put("eph", transfer.eph).put("iv", transfer.iv).put("ct", transfer.ct)).toString())
        }
    }
}
