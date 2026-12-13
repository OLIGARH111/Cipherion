package androidx.compose.ui.graphics

/** Картинка, нарисованная через android.graphics, — для Image() в Compose. */
fun android.graphics.Bitmap.asImageBitmap(): ImageBitmap = this.skia.asComposeImageBitmap()
