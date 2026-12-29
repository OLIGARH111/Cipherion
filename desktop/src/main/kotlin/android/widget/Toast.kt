package android.widget

import android.content.Context

/** Короткое сообщение внизу окна (рисует io.cipherion.desktop.ToastHost). */
class Toast private constructor(private val text: String) {
    companion object {
        const val LENGTH_SHORT = 0; const val LENGTH_LONG = 1
        @Volatile var sink: (String) -> Unit = {}
        fun makeText(c: Context?, text: CharSequence?, d: Int) = Toast(text?.toString() ?: "")
    }
    fun show() = sink(text)
}
