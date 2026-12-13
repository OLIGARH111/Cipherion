package io.cipherion.app.data

import java.io.File
import java.security.SecureRandom
import java.util.Base64
import java.util.concurrent.TimeUnit
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/**
 * Ключ устройства, которым зашифрованы ключи E2E и ключ истории. На Windows он хранится под защитой
 * DPAPI (CurrentUser): расшифровать файл может только эта учётная запись Windows на этом компьютере.
 * На других системах файл доступен только владельцу.
 */
class KeyVault(private val file: File) {
    @Volatile private var cached: SecretKey? = null
    private val windows = System.getProperty("os.name").orEmpty().startsWith("Windows")

    @Synchronized fun key(): SecretKey {
        cached?.let { return it }
        val raw = if (file.exists()) read() else create()
        return SecretKeySpec(raw, "AES").also { cached = it }
    }

    private fun read(): ByteArray {
        val text = file.readText().trim()
        return when {
            text.startsWith("dpapi:") -> dpapi("Unprotect", Base64.getDecoder().decode(text.removePrefix("dpapi:")))
            text.startsWith("plain:") -> Base64.getDecoder().decode(text.removePrefix("plain:"))
            else -> error("Неизвестный формат ключа устройства")
        }
    }

    private fun create(): ByteArray {
        val raw = ByteArray(32).also { SecureRandom().nextBytes(it) }
        file.parentFile.mkdirs()
        val stored = if (windows) runCatching { "dpapi:" + Base64.getEncoder().encodeToString(dpapi("Protect", raw)) }.getOrNull() else null
        file.writeText(stored ?: ("plain:" + Base64.getEncoder().encodeToString(raw)))
        runCatching { file.setReadable(false, false); file.setReadable(true, true); file.setWritable(false, false); file.setWritable(true, true) }
        return raw
    }

    /** DPAPI через PowerShell: вызывается один раз за запуск. */
    private fun dpapi(op: String, data: ByteArray): ByteArray {
        val script = "Add-Type -AssemblyName System.Security; " +
            "\$b=[Convert]::FromBase64String([Console]::In.ReadLine()); " +
            "\$r=[Security.Cryptography.ProtectedData]::$op(\$b,\$null,'CurrentUser'); " +
            "[Console]::Out.Write([Convert]::ToBase64String(\$r))"
        val p = ProcessBuilder("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script)
            .redirectErrorStream(false).start()
        p.outputStream.bufferedWriter().use { it.write(Base64.getEncoder().encodeToString(data)); it.newLine() }
        val out = p.inputStream.bufferedReader().readText().trim()
        if (!p.waitFor(30, TimeUnit.SECONDS) || p.exitValue() != 0 || out.isEmpty()) error("DPAPI недоступен")
        return Base64.getDecoder().decode(out)
    }
}
