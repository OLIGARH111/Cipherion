package io.cipherion.app

import io.cipherion.app.crypto.E2E
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.security.KeyFactory
import java.security.spec.PKCS8EncodedKeySpec

class E2ECompatTest {
    private fun vector() = JSONObject(javaClass.classLoader!!.getResource("e2e-web-vector.json").readText())

    @Test
    fun opensEnvelopeSealedByWebClient() {
        val v = vector()
        val priv = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(E2E.unb64(v.getString("recipientEcdhPkcs8"))))
        val opened = E2E.open(v.getString("chat"), E2E.Envelope.parse(v.getJSONObject("envelope").toString()), v.getString("senderEcdsa"), v.getString("recipientDevice"), priv)
        assertEquals(v.getString("body"), opened!!.content.getString("b"))
    }

    @Test
    fun rejectsTamperedEnvelope() {
        val v = vector(); val e = v.getJSONObject("envelope"); e.put("ct", E2E.b64(E2E.unb64(e.getString("ct")).also { it[0] = (it[0] + 1).toByte() }))
        val failed = runCatching { E2E.open(v.getString("chat"), E2E.Envelope.parse(e.toString()), v.getString("senderEcdsa"), v.getString("recipientDevice"), null) }.isFailure
        assertTrue(failed)
    }

    @Test
    fun envelopeForAnotherDeviceIsNotOpened() {
        val v = vector()
        assertNull(E2E.open(v.getString("chat"), E2E.Envelope.parse(v.getJSONObject("envelope").toString()), v.getString("senderEcdsa"), "other", null))
    }

    @Test
    fun nativeRoundTripAndVectorForWeb() {
        val chat = "chat-1"; val sign = E2E.generateKeyPair(); val me = E2E.generateKeyPair(); val peer = E2E.generateKeyPair()
        val body = "Привет из Android 📱 \"x\" \\ y\nz"
        val targets = listOf(E2E.Target("dev-me", "u1", E2E.b64(E2E.rawPublic(me.public))), E2E.Target("dev-peer", "u2", E2E.b64(E2E.rawPublic(peer.public))))
        val env = E2E.seal(chat, "dev-me", sign.private, targets, JSONObject().put("b", body).put("t", 1L))
        val senderRaw = E2E.b64(E2E.rawPublic(sign.public))
        assertEquals(body, E2E.open(chat, env, senderRaw, "dev-peer", peer.private)!!.content.getString("b"))
        assertEquals(64, E2E.unb64(env.sig).size)
        // Для проверки веб-реализацией: node android/tools/e2e-vectors.mjs verify <файл>
        System.getenv("E2E_NATIVE_VECTOR")?.let { path ->
            File(path).writeText(JSONObject().put("chat", chat).put("body", body).put("recipientDevice", "dev-peer")
                .put("recipientEcdhPkcs8", E2E.b64(peer.private.encoded)).put("senderEcdsa", senderRaw).put("envelope", env.toJson())
                .put("file", sealedFileVector()).toString())
        }
    }

    /** Зашифрованное вложение: браузер должен открыть его тем же sealedURL(). */
    private fun sealedFileVector(): JSONObject {
        val plain = ByteArray(5000) { (it * 31 % 251).toByte() }
        val s = io.cipherion.app.crypto.SealedFile.encrypt(plain)
        return JSONObject().put("k", E2E.b64(s.key)).put("iv", E2E.b64(s.iv)).put("data", E2E.b64(s.data)).put("plain", E2E.b64(plain))
    }

    @Test
    fun sealedFileRoundTrip() {
        val plain = "фото".toByteArray()
        val s = io.cipherion.app.crypto.SealedFile.encrypt(plain)
        assertTrue(plain.contentEquals(io.cipherion.app.crypto.SealedFile.decrypt(s.data, s.key, s.iv)))
    }

    @Test
    fun signatureFormatConversion() {
        repeat(20) {
            val k = E2E.generateKeyPair(); val data = "x$it".toByteArray()
            val sig = E2E.sign(k.private, data)
            assertTrue(E2E.verify(k.public, data, sig))
        }
    }
}
