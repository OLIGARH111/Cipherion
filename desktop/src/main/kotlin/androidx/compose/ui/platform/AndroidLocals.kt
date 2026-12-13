package androidx.compose.ui.platform

import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf

/** Контекст приложения для общего с Android кода (папки данных, настройки, буфер обмена). */
val LocalContext = staticCompositionLocalOf<android.content.Context> { error("LocalContext не задан") }

/** Размер окна в dp — вместо размера экрана телефона. */
class Configuration(val screenWidthDp: Int, val screenHeightDp: Int) {
    val orientation get() = if (screenWidthDp > screenHeightDp) 2 else 1
    companion object { const val ORIENTATION_LANDSCAPE = 2; const val ORIENTATION_PORTRAIT = 1 }
}
val LocalConfiguration = compositionLocalOf { Configuration(1200, 800) }
