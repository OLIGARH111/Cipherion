package android.util

object Base64 {
    const val DEFAULT = 0; const val NO_WRAP = 2; const val URL_SAFE = 8; const val NO_PADDING = 1
    fun encodeToString(b: ByteArray, flags: Int): String {
        var e = if (flags and URL_SAFE != 0) java.util.Base64.getUrlEncoder() else java.util.Base64.getEncoder()
        if (flags and NO_PADDING != 0) e = e.withoutPadding()
        return e.encodeToString(b)
    }
    fun encode(b: ByteArray, flags: Int): ByteArray = encodeToString(b, flags).toByteArray()
    fun decode(s: String, flags: Int): ByteArray {
        val clean = s.trim().replace("\n", "").replace("\r", "")
        return if (flags and URL_SAFE != 0 || clean.contains('-') || clean.contains('_')) java.util.Base64.getUrlDecoder().decode(clean.trimEnd('=')) else java.util.Base64.getMimeDecoder().decode(clean)
    }
    fun decode(b: ByteArray, flags: Int): ByteArray = decode(String(b), flags)
}

open class LruCache<K : Any, V : Any>(private val maxSize: Int) {
    private val map = object : LinkedHashMap<K, V>(16, .75f, true) {}
    private var size = 0
    protected open fun sizeOf(key: K, value: V): Int = 1
    @Synchronized fun get(key: K): V? = map[key]
    @Synchronized fun put(key: K, value: V): V? {
        val old = map.put(key, value); size += sizeOf(key, value); if (old != null) size -= sizeOf(key, old)
        while (size > maxSize && map.isNotEmpty()) { val e = map.entries.iterator().next(); map.remove(e.key); size -= sizeOf(e.key, e.value) }
        return old
    }
    @Synchronized fun remove(key: K): V? = map.remove(key)?.also { size -= sizeOf(key, it) }
    @Synchronized fun evictAll() { map.clear(); size = 0 }
    @Synchronized fun snapshot(): Map<K, V> = LinkedHashMap(map)
}

object Log {
    fun d(t: String?, m: String?) = 0; fun i(t: String?, m: String?) = 0
    fun w(t: String?, m: String?) = 0; fun w(t: String?, m: String?, e: Throwable?) = 0
    fun e(t: String?, m: String?) = 0; fun e(t: String?, m: String?, e: Throwable?) = 0
}
