package io.cipherion.app.ui

import android.graphics.Bitmap
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer

/** Читает QR-код со снимка камеры (без отдельной библиотеки сканера). */
fun decodeQr(bitmap: Bitmap): String? = runCatching {
    val px = IntArray(bitmap.width * bitmap.height)
    bitmap.getPixels(px, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
    val reader = MultiFormatReader().apply { setHints(mapOf(DecodeHintType.TRY_HARDER to true, DecodeHintType.POSSIBLE_FORMATS to listOf(com.google.zxing.BarcodeFormat.QR_CODE))) }
    reader.decodeWithState(BinaryBitmap(HybridBinarizer(RGBLuminanceSource(bitmap.width, bitmap.height, px)))).text
}.getOrNull()

/** Снимок камерой и разбор QR-кода; onResult(null) — код не найден. */
@androidx.compose.runtime.Composable
fun rememberQrScanner(onResult: (String?) -> Unit): () -> Unit {
    val context = androidx.compose.ui.platform.LocalContext.current
    val file = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<java.io.File?>(null) }
    val launcher = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.TakePicture()) { ok ->
        val f = file.value
        if (!ok || f == null) return@rememberLauncherForActivityResult
        val opts = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
        android.graphics.BitmapFactory.decodeFile(f.path, opts)
        var sample = 1; while (maxOf(opts.outWidth, opts.outHeight) / sample > 2000) sample *= 2
        val bmp = android.graphics.BitmapFactory.decodeFile(f.path, android.graphics.BitmapFactory.Options().apply { inSampleSize = sample })
        onResult(bmp?.let { decodeQr(it) }); f.delete()
    }
    return {
        val f = io.cipherion.app.CipherionApp.repo.media.fileFor("qr-${System.currentTimeMillis()}.jpg"); file.value = f
        runCatching { launcher.launch(androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".files", f)) }.onFailure { toastText(context, "Камера недоступна") }
    }
}
