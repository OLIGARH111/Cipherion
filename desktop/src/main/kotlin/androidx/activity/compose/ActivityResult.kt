package androidx.activity.compose

import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState

class ManagedActivityResultLauncher<I, O>(private val launchFn: (I) -> Unit) {
    fun launch(input: I) = launchFn(input)
    fun launch(input: I, options: Any?) = launchFn(input)
}

/** Выбор файлов, фото и прочие «действия Android» — через окна Windows (см. ActivityResultContracts). */
@Composable
fun <I, O> rememberLauncherForActivityResult(contract: ActivityResultContract<I, O>, onResult: (O) -> Unit): ManagedActivityResultLauncher<I, O> {
    val cb = rememberUpdatedState(onResult)
    return remember(contract) { ManagedActivityResultLauncher { input -> contract.run(input) { cb.value(it) } } }
}
