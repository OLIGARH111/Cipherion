package android.os

object Build {
    object VERSION { const val SDK_INT = 35; const val RELEASE = "Windows" }
    object VERSION_CODES { const val O = 26; const val P = 28; const val Q = 29; const val R = 30; const val S = 31; const val TIRAMISU = 33; const val UPSIDE_DOWN_CAKE = 34 }
    val MODEL: String = System.getProperty("os.name") ?: "Windows"
    val MANUFACTURER: String = "PC"
}
class Looper private constructor() { companion object { fun getMainLooper() = Looper(); fun myLooper() = Looper() } }
class Handler(looper: Looper? = null) {
    fun post(r: Runnable): Boolean { javax.swing.SwingUtilities.invokeLater(r); return true }
    fun postDelayed(r: Runnable, ms: Long): Boolean { val t = javax.swing.Timer(ms.toInt()) { r.run() }; t.isRepeats = false; t.start(); return true }
}
