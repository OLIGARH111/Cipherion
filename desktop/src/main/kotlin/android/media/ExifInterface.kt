package android.media

import java.io.File

/** Только поворот снимка (тег Orientation) — нужен, чтобы сжатое фото не легло набок. */
class ExifInterface(path: String) {
    companion object {
        const val TAG_ORIENTATION = "Orientation"
        const val ORIENTATION_NORMAL = 1; const val ORIENTATION_ROTATE_180 = 3; const val ORIENTATION_ROTATE_90 = 6; const val ORIENTATION_ROTATE_270 = 8
    }
    private val orientation: Int = runCatching { read(File(path)) }.getOrDefault(ORIENTATION_NORMAL)
    fun getAttributeInt(tag: String, def: Int) = if (tag == TAG_ORIENTATION) orientation else def

    private fun read(f: File): Int {
        val b = f.inputStream().use { it.readNBytes(256 * 1024) }
        if (b.size < 4 || b[0] != 0xFF.toByte() || b[1] != 0xD8.toByte()) return ORIENTATION_NORMAL
        var i = 2
        while (i + 4 < b.size) {
            if (b[i] != 0xFF.toByte()) return ORIENTATION_NORMAL
            val marker = b[i + 1].toInt() and 0xff
            val len = ((b[i + 2].toInt() and 0xff) shl 8) or (b[i + 3].toInt() and 0xff)
            if (marker == 0xE1 && i + 10 < b.size && String(b, i + 4, 4) == "Exif") {
                val t = i + 10; val le = b[t] == 'I'.code.toByte()
                fun u16(p: Int) = if (le) (b[p].toInt() and 0xff) or ((b[p + 1].toInt() and 0xff) shl 8) else ((b[p].toInt() and 0xff) shl 8) or (b[p + 1].toInt() and 0xff)
                fun u32(p: Int) = if (le) u16(p) or (u16(p + 2) shl 16) else (u16(p) shl 16) or u16(p + 2)
                val ifd = t + u32(t + 4); val n = u16(ifd)
                for (k in 0 until n) { val e = ifd + 2 + k * 12; if (e + 12 > b.size) break; if (u16(e) == 0x0112) return u16(e + 8) }
                return ORIENTATION_NORMAL
            }
            if (marker == 0xDA) return ORIENTATION_NORMAL
            i += 2 + len
        }
        return ORIENTATION_NORMAL
    }
}
