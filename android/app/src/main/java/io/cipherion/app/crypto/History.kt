package io.cipherion.app.crypto

import java.security.KeyPair
import java.security.MessageDigest
import java.security.PrivateKey
import java.text.Normalizer
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * Ключ истории аккаунта — как раздел «History key» в public/e2e.js.
 * Один симметричный ключ на аккаунт есть только у его устройств. Устройство, которое может открыть сообщение,
 * заворачивает ключ сообщения ключом истории (грант) и отдаёт серверу; новое устройство, получив ключ истории
 * по QR или из резервной копии с паролем, открывает старые сообщения через эти гранты.
 */
object History {
    class Key(val keyId: String, val raw: ByteArray)
    class Grant(val iv: String, val k: String)
    class Backup(val salt: String, val iv: String, val ct: String, val iter: Int)
    class Transfer(val keyId: String, val eph: String, val iv: String, val ct: String)

    const val BACKUP_ITERATIONS = 600_000
    private fun utf8(s: String) = s.toByteArray(Charsets.UTF_8)

    fun keyId(raw: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(utf8("cipherion-history-id-v1|") + raw).joinToString("") { "%02x".format(it) }.take(32)

    fun newKey(): Key = E2E.randomBytes(32).let { Key(keyId(it), it) }

    fun grant(key: Key, messageId: String, contentKey: ByteArray): Grant {
        val iv = E2E.randomBytes(12)
        return Grant(E2E.b64(iv), E2E.b64(E2E.gcmEncrypt(key.raw, iv, contentKey, utf8("cipherion-grant-v1|$messageId"))))
    }

    fun openGrant(key: Key, messageId: String, iv: String, k: String): ByteArray =
        E2E.gcmDecrypt(key.raw, E2E.unb64(iv), E2E.unb64(k), utf8("cipherion-grant-v1|$messageId"))

    private fun passwordKey(password: String, salt: ByteArray, iter: Int): ByteArray {
        val normal = Normalizer.normalize(password, Normalizer.Form.NFKC)
        val spec = PBEKeySpec(normal.toCharArray(), salt, iter, 256)
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
    }

    fun backup(key: Key, password: String, iter: Int = BACKUP_ITERATIONS): Backup {
        val salt = E2E.randomBytes(16); val iv = E2E.randomBytes(12)
        val ct = E2E.gcmEncrypt(passwordKey(password, salt, iter), iv, key.raw, utf8("cipherion-backup-v1|${key.keyId}"))
        return Backup(E2E.b64(salt), E2E.b64(iv), E2E.b64(ct), iter)
    }

    /** Бросает исключение при неверном пароле. */
    fun restore(keyId: String, b: Backup, password: String): Key {
        val raw = E2E.gcmDecrypt(passwordKey(password, E2E.unb64(b.salt), b.iter), E2E.unb64(b.iv), E2E.unb64(b.ct), utf8("cipherion-backup-v1|$keyId"))
        require(keyId(raw) == keyId) { "Ключ не прошёл проверку" }
        return Key(keyId, raw)
    }

    private fun transferKey(priv: PrivateKey, publicRaw: String, keyId: String): ByteArray =
        E2E.hkdf(E2E.ecdh(priv, E2E.publicFromRaw(E2E.unb64(publicRaw))), ByteArray(32), utf8("cipherion-history-transfer-v1|$keyId"))

    /** Заворачивает ключ истории для одноразового ключа принимающего устройства. */
    fun wrapFor(key: Key, receiverPub: String): Transfer {
        val eph = E2E.generateKeyPair(); val iv = E2E.randomBytes(12)
        val ct = E2E.gcmEncrypt(transferKey(eph.private, receiverPub, key.keyId), iv, key.raw)
        return Transfer(key.keyId, E2E.b64(E2E.rawPublic(eph.public)), E2E.b64(iv), E2E.b64(ct))
    }

    fun accept(receiver: KeyPair, t: Transfer): Key {
        val raw = E2E.gcmDecrypt(transferKey(receiver.private, t.eph, t.keyId), E2E.unb64(t.iv), E2E.unb64(t.ct))
        require(keyId(raw) == t.keyId) { "Ключ не прошёл проверку" }
        return Key(t.keyId, raw)
    }

    fun urlKey(pub: String) = pub.replace('+', '-').replace('/', '_').trimEnd('=')
    fun fromUrlKey(text: String): String? = runCatching {
        val s = text.replace('-', '+').replace('_', '/'); val padded = s + "===".take((4 - s.length % 4) % 4)
        padded.takeIf { E2E.unb64(it).size == 65 }
    }.getOrNull()

    /** Проверочные цифры, как fingerprint() на сайте. */
    fun fingerprint(pub: String): String {
        val d = MessageDigest.getInstance("SHA-256").digest(E2E.unb64(pub))
        return listOf(0, 2, 4, 6).joinToString(" ") { i -> ((((d[i].toInt() and 0xff) shl 8) or (d[i + 1].toInt() and 0xff)) % 10000).toString().padStart(4, '0') }
    }
}
