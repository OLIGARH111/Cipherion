package android.content

import android.net.Uri

class Intent(var action: String? = null, var data: Uri? = null) {
    constructor(action: String) : this(action, null)
    constructor(context: Context, cls: Class<*>) : this(null, null)
    companion object {
        const val ACTION_VIEW = "android.intent.action.VIEW"
        const val ACTION_SEND = "android.intent.action.SEND"
        const val ACTION_SEND_MULTIPLE = "android.intent.action.SEND_MULTIPLE"
        const val ACTION_DIAL = "android.intent.action.DIAL"
        const val ACTION_SENDTO = "android.intent.action.SENDTO"
        const val EXTRA_TEXT = "android.intent.extra.TEXT"
        const val EXTRA_STREAM = "android.intent.extra.STREAM"
        const val EXTRA_SUBJECT = "android.intent.extra.SUBJECT"
        const val EXTRA_TITLE = "android.intent.extra.TITLE"
        const val FLAG_ACTIVITY_NEW_TASK = 0x10000000
        const val FLAG_GRANT_READ_URI_PERMISSION = 1
        fun createChooser(target: Intent, title: CharSequence?): Intent = target
    }
    private val extras = HashMap<String, Any?>()
    private var mime: String? = null
    fun getType(): String? = mime
    fun setType(t: String?): Intent { mime = t; return this }
    var flags = 0
    fun putExtra(k: String, v: String?): Intent { extras[k] = v; return this }
    fun putExtra(k: String, v: Uri?): Intent { extras[k] = v; return this }
    fun putExtra(k: String, v: Int): Intent { extras[k] = v; return this }
    fun putExtra(k: String, v: Boolean): Intent { extras[k] = v; return this }
    fun getStringExtra(k: String) = extras[k] as? String
    fun addFlags(f: Int): Intent { flags = flags or f; return this }
    fun setDataAndType(u: Uri?, t: String?): Intent { data = u; mime = t; return this }
    fun setPackage(p: String?): Intent = this
}
