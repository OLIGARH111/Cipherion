package io.cipherion.app.crypto

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Шифрование вложений как в public/sealed-media.js: AES-256-GCM, AAD «cipherion-file-v1». */
object SealedFile {
    private val AAD = "cipherion-file-v1".toByteArray()
    class Sealed(val data: ByteArray, val key: ByteArray, val iv: ByteArray)

    fun encrypt(plain: ByteArray): Sealed {
        val rnd = SecureRandom(); val key = ByteArray(32).also(rnd::nextBytes); val iv = ByteArray(12).also(rnd::nextBytes)
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv)); updateAAD(AAD) }
        return Sealed(c.doFinal(plain), key, iv)
    }

    fun decrypt(data: ByteArray, key: ByteArray, iv: ByteArray): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv)); updateAAD(AAD) }
        return c.doFinal(data)
    }
}
