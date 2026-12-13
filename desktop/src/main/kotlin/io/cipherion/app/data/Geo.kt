package io.cipherion.app.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

class Location(val latitude: Double, val longitude: Double, val accuracy: Float, val time: Long = System.currentTimeMillis())

/**
 * Текущая точка компьютера через службу геолокации Windows (как getCurrentPosition на сайте, тайм-аут 20 с).
 * Если геолокация в Windows выключена, бросает понятную ошибку.
 */
object Geo {
    suspend fun current(context: Context): Location? = withContext(Dispatchers.IO) {
        if (!System.getProperty("os.name").orEmpty().startsWith("Windows")) throw IllegalStateException("Геолокация доступна только в Windows")
        val script = "Add-Type -AssemblyName System.Device; \$w=New-Object System.Device.Location.GeoCoordinateWatcher('High'); " +
            "\$null=\$w.TryStart(\$false,[TimeSpan]::FromSeconds(15)); \$i=0; while(\$w.Status -ne 'Ready' -and \$i -lt 40){Start-Sleep -Milliseconds 250;\$i++}; " +
            "\$c=\$w.Position.Location; if(\$c.IsUnknown){exit 2}; " +
            "[Console]::Out.Write(('{0};{1};{2}' -f \$c.Latitude.ToString([cultureinfo]::InvariantCulture),\$c.Longitude.ToString([cultureinfo]::InvariantCulture),\$c.HorizontalAccuracy.ToString([cultureinfo]::InvariantCulture)))"
        val p = ProcessBuilder("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script).start()
        val out = p.inputStream.bufferedReader().readText().trim()
        if (!p.waitFor(20, TimeUnit.SECONDS)) { p.destroyForcibly(); return@withContext null }
        if (p.exitValue() != 0) throw IllegalStateException("Включите геолокацию в настройках Windows: Параметры → Конфиденциальность → Расположение")
        val parts = out.split(';')
        if (parts.size < 3) null else Location(parts[0].toDouble(), parts[1].toDouble(), parts[2].toDoubleOrNull()?.toFloat() ?: 0f)
    }
}
