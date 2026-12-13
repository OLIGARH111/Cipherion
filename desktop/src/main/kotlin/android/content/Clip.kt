package android.content

import java.awt.Toolkit
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection

class ClipData private constructor(val text: String) {
    class Item(val text: CharSequence?) { fun coerceToText(c: Context?): CharSequence = text ?: "" }
    val itemCount get() = 1
    fun getItemAt(i: Int) = Item(text)
    companion object { fun newPlainText(label: CharSequence?, text: CharSequence?) = ClipData(text?.toString() ?: "") }
}

class ClipboardManager {
    fun setPrimaryClip(clip: ClipData) { runCatching { Toolkit.getDefaultToolkit().systemClipboard.setContents(StringSelection(clip.text), null) } }
    val primaryClip: ClipData? get() = runCatching { ClipData.newPlainText("", Toolkit.getDefaultToolkit().systemClipboard.getData(DataFlavor.stringFlavor) as String) }.getOrNull()
    fun hasPrimaryClip() = primaryClip != null
}
