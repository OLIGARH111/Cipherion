package androidx.activity.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.mutableStateListOf

/** «Назад» на компьютере — клавиша Esc: срабатывает последний открытый обработчик. */
object BackDispatcher {
    internal val handlers = mutableStateListOf<Handler>()
    class Handler(var enabled: Boolean, var onBack: () -> Unit)
    /** true, если нажатие обработано. */
    fun back(): Boolean { val h = handlers.lastOrNull { it.enabled } ?: return false; h.onBack(); return true }
}

@Composable
fun BackHandler(enabled: Boolean = true, onBack: () -> Unit) {
    val current = rememberUpdatedState(onBack)
    val h = androidx.compose.runtime.remember { BackDispatcher.Handler(enabled) { current.value() } }
    h.enabled = enabled
    DisposableEffect(h) { BackDispatcher.handlers.add(h); onDispose { BackDispatcher.handlers.remove(h) } }
}
