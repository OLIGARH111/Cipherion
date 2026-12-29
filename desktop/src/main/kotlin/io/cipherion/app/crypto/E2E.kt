package io.cipherion.app.crypto

import org.json.JSONArray
import org.json.JSONObject
import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Сквозное шифрование, совместимое с веб-клиентом (public/e2e.js, docs/E2E.md):
 * P-256 ECDH + HKDF-SHA-256 для обёртки ключа, AES-256-GCM для текста, ECDSA P-256 (подпись r‖s) для конверта.
 */
object E2E {
    private val random = SecureRandom()
    private val b64e = Base64.getEncoder()
    private val b64d = Base64.getDecoder()

    fun b64(bytes: ByteArray): String = b64e.encodeToString(bytes)
    fun unb64(text: String): ByteArray = b64d.decode(text)
    fun randomBytes(n: Int) = ByteArray(n).also { random.nextBytes(it) }

    val params: ECParameterSpec by lazy {
        val g = KeyPairGenerator.getInstance("EC"); g.initialize(ECGenParameterSpec("secp256r1"))
        (g.generateKeyPair().public as ECPublicKey).params
    }

    fun generateKeyPair(): KeyPair {
        val g = KeyPairGenerator.getInstance("EC"); g.initialize(ECGenParameterSpec("secp256r1"), random)
        return g.generateKeyPair()
    }

    /** Открытый ключ в формате WebCrypto «raw»: 0x04 ‖ X ‖ Y. */
    fun rawPublic(key: PublicKey): ByteArray {
        val w = (key as ECPublicKey).w
        return byteArrayOf(4) + fixed(w.affineX) + fixed(w.affineY)
    }

    fun publicFromRaw(raw: ByteArray): PublicKey {
        require(raw.size == 65 && raw[0] == 4.toByte()) { "Invalid point" }
        val point = ECPoint(BigInteger(1, raw.copyOfRange(1, 33)), BigInteger(1, raw.copyOfRange(33, 65)))
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(point, params))
    }

    private fun fixed(n: BigInteger): ByteArray {
        val b = n.toByteArray()
        return when {
            b.size == 32 -> b
            b.size > 32 -> b.copyOfRange(b.size - 32, b.size)
            else -> ByteArray(32 - b.size) + b
        }
    }

    fun ecdh(privateKey: PrivateKey, peer: PublicKey): ByteArray =
        KeyAgreement.getInstance("ECDH").run { init(privateKey); doPhase(peer, true); generateSecret() }

    fun hkdf(ikm: ByteArray, salt: ByteArray, info: ByteArray, length: Int = 32): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(if (salt.isEmpty()) ByteArray(32) else salt, "HmacSHA256"))
        val prk = mac.doFinal(ikm)
        mac.init(SecretKeySpec(prk, "HmacSHA256"))
        var t = ByteArray(0); val out = java.io.ByteArrayOutputStream(); var i = 1
        while (out.size() < length) { mac.update(t); mac.update(info); mac.update(i.toByte()); t = mac.doFinal(); out.write(t); i++ }
        return out.toByteArray().copyOf(length)
    }

    fun gcmEncrypt(key: ByteArray, iv: ByteArray, plain: ByteArray, aad: ByteArray? = null): ByteArray =
        Cipher.getInstance("AES/GCM/NoPadding").run {
            init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv)); aad?.let { updateAAD(it) }; doFinal(plain)
        }

    fun gcmDecrypt(key: ByteArray, iv: ByteArray, sealed: ByteArray, aad: ByteArray? = null): ByteArray =
        Cipher.getInstance("AES/GCM/NoPadding").run {
            init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv)); aad?.let { updateAAD(it) }; doFinal(sealed)
        }

    /** Подпись в формате WebCrypto (r ‖ s, 64 байта). */
    fun sign(privateKey: PrivateKey, data: ByteArray): ByteArray {
        val der = Signature.getInstance("SHA256withECDSA").run { initSign(privateKey); update(data); sign() }
        return derToRaw(der)
    }

    fun verify(publicKey: PublicKey, data: ByteArray, raw: ByteArray): Boolean = runCatching {
        Signature.getInstance("SHA256withECDSA").run { initVerify(publicKey); update(data); verify(rawToDer(raw)) }
    }.getOrDefault(false)

    fun derToRaw(der: ByteArray): ByteArray {
        var p = 2; if (der[1].toInt() and 0x80 != 0) p = 2 + (der[1].toInt() and 0x7f)
        fun int(): BigInteger { require(der[p] == 0x02.toByte()); val len = der[p + 1].toInt(); val v = BigInteger(1, der.copyOfRange(p + 2, p + 2 + len)); p += 2 + len; return v }
        val r = int(); val s = int()
        return fixed(r) + fixed(s)
    }

    fun rawToDer(raw: ByteArray): ByteArray {
        require(raw.size == 64)
        fun enc(b: ByteArray): ByteArray { val v = BigInteger(1, b).toByteArray(); return byteArrayOf(0x02, v.size.toByte()) + v }
        val body = enc(raw.copyOfRange(0, 32)) + enc(raw.copyOfRange(32, 64))
        return byteArrayOf(0x30, body.size.toByte()) + body
    }

    /** Строка подписи — как JSON.stringify(['cipherion-e2e-v1',chat,from,eph,iv,ct,keys]) в браузере. */
    fun signedPayload(chat: String, from: String, eph: String, iv: String, ct: String, keys: List<WrappedKey>): ByteArray {
        val sb = StringBuilder("[")
        listOf("cipherion-e2e-v1", chat, from, eph, iv, ct).forEach { sb.append(jsString(it)).append(',') }
        sb.append('[')
        keys.forEachIndexed { i, k ->
            if (i > 0) sb.append(',')
            sb.append("{\"d\":").append(jsString(k.d)).append(",\"iv\":").append(jsString(k.iv)).append(",\"k\":").append(jsString(k.k)).append('}')
        }
        sb.append("]]")
        return sb.toString().toByteArray(Charsets.UTF_8)
    }

    /** Экранирование строки как в JSON.stringify. */
    fun jsString(s: String): String {
        val sb = StringBuilder("\"")
        for (c in s) when {
            c == '"' -> sb.append("\\\"")
            c == '\\' -> sb.append("\\\\")
            c == '\n' -> sb.append("\\n")
            c == '\r' -> sb.append("\\r")
            c == '\t' -> sb.append("\\t")
            c == '\b' -> sb.append("\\b")
            c == '\u000c' -> sb.append("\\f")
            c < ' ' -> sb.append(String.format("\\u%04x", c.code))
            c.isSurrogate() -> {
                // Одиночные суррогаты JSON.stringify экранирует, пары оставляет как есть.
                sb.append(c)
            }
            else -> sb.append(c)
        }
        return sb.append('"').toString()
    }

    fun wrappingKey(privateKey: PrivateKey, publicRaw: String, chat: String, deviceId: String): ByteArray {
        val bits = ecdh(privateKey, publicFromRaw(unb64(publicRaw)))
        return hkdf(bits, ByteArray(32), "cipherion-wrap-v1|$chat|$deviceId".toByteArray(Charsets.UTF_8))
    }

    data class WrappedKey(val d: String, val iv: String, val k: String)
    data class Target(val id: String, val user: String, val ecdh: String)
    data class Envelope(val from: String, val eph: String, val iv: String, val ct: String, val keys: List<WrappedKey>, val sig: String) {
        fun toJson(): JSONObject = JSONObject().apply {
            put("v", 1); put("from", from); put("eph", eph); put("iv", iv); put("ct", ct)
            put("keys", JSONArray().apply { keys.forEach { put(JSONObject().put("d", it.d).put("iv", it.iv).put("k", it.k)) } })
            put("sig", sig)
        }

        companion object {
            fun parse(text: String): Envelope {
                val o = JSONObject(text); require(o.optInt("v") == 1) { "Unknown version" }
                val keys = o.getJSONArray("keys").let { a -> (0 until a.length()).map { a.getJSONObject(it).let { k -> WrappedKey(k.getString("d"), k.getString("iv"), k.getString("k")) } } }
                return Envelope(o.getString("from"), o.getString("eph"), o.getString("iv"), o.getString("ct"), keys, o.getString("sig"))
            }
        }
    }

    /** Шифрует содержимое ({b, t, ...}) для всех устройств чата и подписывает конверт ключом устройства. */
    fun seal(chat: String, deviceId: String, signKey: PrivateKey, targets: List<Target>, content: JSONObject): Envelope {
        val raw = randomBytes(32); val iv = randomBytes(12)
        val ct = gcmEncrypt(raw, iv, content.toString().toByteArray(Charsets.UTF_8), "cipherion-e2e-v1|$chat".toByteArray(Charsets.UTF_8))
        val eph = generateKeyPair()
        val ephRaw = b64(rawPublic(eph.public))
        val wrapped = targets.map { d ->
            val wiv = randomBytes(12)
            WrappedKey(d.id, b64(wiv), b64(gcmEncrypt(wrappingKey(eph.private, d.ecdh, chat, d.id), wiv, raw)))
        }
        val sig = sign(signKey, signedPayload(chat, deviceId, ephRaw, b64(iv), b64(ct), wrapped))
        return Envelope(deviceId, ephRaw, b64(iv), b64(ct), wrapped, b64(sig))
    }

    class Opened(val content: JSONObject, val contentKey: ByteArray)

    /**
     * Проверяет подпись устройства-автора и расшифровывает. Возвращает null, если конверт адресован не этому устройству.
     * Бросает исключение на поддельный или повреждённый конверт.
     */
    fun open(chat: String, envelope: Envelope, senderEcdsaRaw: String, myDeviceId: String?, myEcdh: PrivateKey?): Opened? {
        val ok = verify(publicFromRaw(unb64(senderEcdsaRaw)), signedPayload(chat, envelope.from, envelope.eph, envelope.iv, envelope.ct, envelope.keys), unb64(envelope.sig))
        if (!ok) throw SecurityException("Bad signature")
        val slot = envelope.keys.firstOrNull { it.d == myDeviceId } ?: return null
        val raw = gcmDecrypt(wrappingKey(myEcdh!!, envelope.eph, chat, myDeviceId!!), unb64(slot.iv), unb64(slot.k))
        return Opened(decryptContent(chat, envelope, raw), raw)
    }

    fun decryptContent(chat: String, envelope: Envelope, raw: ByteArray): JSONObject {
        val plain = gcmDecrypt(raw, unb64(envelope.iv), unb64(envelope.ct), "cipherion-e2e-v1|$chat".toByteArray(Charsets.UTF_8))
        return JSONObject(String(plain, Charsets.UTF_8))
    }
}
