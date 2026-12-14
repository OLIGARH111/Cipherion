package io.cipherion.app.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import io.cipherion.app.crypto.E2E
import org.json.JSONObject
import java.security.KeyFactory
import java.security.KeyStore
import java.security.PrivateKey
import java.security.spec.PKCS8EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Ключи этого устройства (ECDH для получения и ECDSA для подписи), как у браузера в веб-версии.
 * Закрытые ключи хранятся зашифрованными ключом из Android Keystore, который нельзя извлечь из телефона.
 */
class DeviceKeys(context: Context) {
    class Device(val user: String, val id: String?, val ecdh: PrivateKey, val ecdsa: PrivateKey, val ecdhRaw: String, val ecdsaRaw: String)

    private val prefs = context.getSharedPreferences("device-keys", Context.MODE_PRIVATE)
    private val alias = "cipherion-device-wrap"

    private fun wrapKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        g.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
        return g.generateKey()
    }

    private fun seal(plain: ByteArray): String {
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, wrapKey())
        return E2E.b64(c.iv) + "." + E2E.b64(c.doFinal(plain))
    }

    private fun unseal(text: String): ByteArray {
        val (iv, ct) = text.split(".")
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, wrapKey(), GCMParameterSpec(128, E2E.unb64(iv)))
        return c.doFinal(E2E.unb64(ct))
    }

    private fun private(bytes: ByteArray): PrivateKey = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(bytes))

    @Synchronized
    fun load(user: String): Device {
        prefs.getString(user, null)?.let { stored ->
            runCatching {
                val o = JSONObject(stored)
                return Device(user, o.optString("id").ifBlank { null }, private(unseal(o.getString("ecdh"))), private(unseal(o.getString("ecdsa"))), o.getString("ecdhRaw"), o.getString("ecdsaRaw"))
            }
        }
        val ecdh = E2E.generateKeyPair(); val ecdsa = E2E.generateKeyPair()
        val device = Device(user, null, ecdh.private, ecdsa.private, E2E.b64(E2E.rawPublic(ecdh.public)), E2E.b64(E2E.rawPublic(ecdsa.public)))
        save(device)
        return device
    }

    @Synchronized
    fun save(d: Device) {
        prefs.edit().putString(d.user, JSONObject()
            .put("id", d.id ?: "")
            .put("ecdh", seal(d.ecdh.encoded)).put("ecdsa", seal(d.ecdsa.encoded))
            .put("ecdhRaw", d.ecdhRaw).put("ecdsaRaw", d.ecdsaRaw).toString()).apply()
    }

    /** Ключ истории аккаунта (public/e2e.js historyKey) — так же закрыт ключом из Android Keystore. */
    @Synchronized
    fun loadHistory(user: String): io.cipherion.app.crypto.History.Key? = prefs.getString("history:" + user, null)?.let { stored ->
        runCatching { val o = JSONObject(stored); io.cipherion.app.crypto.History.Key(o.getString("keyId"), unseal(o.getString("raw"))) }.getOrNull()
    }

    @Synchronized
    fun saveHistory(user: String, key: io.cipherion.app.crypto.History.Key) {
        prefs.edit().putString("history:" + user, JSONObject().put("keyId", key.keyId).put("raw", seal(key.raw)).toString()).apply()
    }

    @Synchronized
    fun dropHistory(user: String) { prefs.edit().remove("history:" + user).apply() }

    fun withId(d: Device, id: String) = Device(d.user, id, d.ecdh, d.ecdsa, d.ecdhRaw, d.ecdsaRaw).also { save(it) }
}
