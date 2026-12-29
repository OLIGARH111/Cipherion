package android.content

import org.json.JSONObject
import java.io.File

interface SharedPreferences {
    val all: Map<String, *>
    fun getString(key: String, def: String?): String?
    fun getInt(key: String, def: Int): Int
    fun getLong(key: String, def: Long): Long
    fun getBoolean(key: String, def: Boolean): Boolean
    fun getFloat(key: String, def: Float): Float
    fun getStringSet(key: String, def: Set<String>?): Set<String>?
    fun contains(key: String): Boolean
    fun edit(): Editor
    interface Editor {
        fun putString(key: String, value: String?): Editor
        fun putInt(key: String, value: Int): Editor
        fun putLong(key: String, value: Long): Editor
        fun putBoolean(key: String, value: Boolean): Editor
        fun putFloat(key: String, value: Float): Editor
        fun putStringSet(key: String, value: Set<String>?): Editor
        fun remove(key: String): Editor
        fun clear(): Editor
        fun apply()
        fun commit(): Boolean
    }
}

/** Настройки в JSON-файле в папке данных приложения (%APPDATA%\Cipherion). */
class FilePreferences(private val file: File) : SharedPreferences {
    private val map = LinkedHashMap<String, Any>()
    init {
        runCatching {
            val o = JSONObject(file.readText())
            for (k in o.keys()) {
                val v = o.get(k)
                map[k] = if (v is org.json.JSONArray) (0 until v.length()).map { v.getString(it) }.toSet() else if (v is JSONObject && v.has("\$long")) v.getLong("\$long") else v
            }
        }
    }
    override val all: Map<String, *> get() = synchronized(map) { HashMap(map) }
    private fun get(k: String) = synchronized(map) { map[k] }
    override fun getString(key: String, def: String?) = get(key) as? String ?: def
    override fun getInt(key: String, def: Int) = (get(key) as? Number)?.toInt() ?: def
    override fun getLong(key: String, def: Long) = (get(key) as? Number)?.toLong() ?: def
    override fun getBoolean(key: String, def: Boolean) = get(key) as? Boolean ?: def
    override fun getFloat(key: String, def: Float) = (get(key) as? Number)?.toFloat() ?: def
    @Suppress("UNCHECKED_CAST") override fun getStringSet(key: String, def: Set<String>?) = (get(key) as? Set<String>) ?: def
    override fun contains(key: String) = synchronized(map) { map.containsKey(key) }
    override fun edit(): SharedPreferences.Editor = Ed()
    private fun save() {
        val o = JSONObject()
        synchronized(map) { for ((k, v) in map) o.put(k, when (v) { is Set<*> -> org.json.JSONArray(v.toList()); is Long -> JSONObject().put("\$long", v); else -> v }) }
        file.parentFile.mkdirs()
        val tmp = File(file.parentFile, file.name + ".tmp"); tmp.writeText(o.toString())
        if (!tmp.renameTo(file)) { file.delete(); tmp.renameTo(file) }
    }
    private inner class Ed : SharedPreferences.Editor {
        private val ops = ArrayList<(MutableMap<String, Any>) -> Unit>()
        private fun op(f: (MutableMap<String, Any>) -> Unit): SharedPreferences.Editor { ops += f; return this }
        override fun putString(key: String, value: String?) = op { if (value == null) it.remove(key) else it[key] = value }
        override fun putInt(key: String, value: Int) = op { it[key] = value }
        override fun putLong(key: String, value: Long) = op { it[key] = value }
        override fun putBoolean(key: String, value: Boolean) = op { it[key] = value }
        override fun putFloat(key: String, value: Float) = op { it[key] = value.toDouble() }
        override fun putStringSet(key: String, value: Set<String>?) = op { if (value == null) it.remove(key) else it[key] = HashSet(value) }
        override fun remove(key: String) = op { it.remove(key) }
        override fun clear() = op { it.clear() }
        override fun apply() { commit() }
        override fun commit(): Boolean { synchronized(map) { ops.forEach { it(map) } }; return runCatching { save() }.isSuccess }
    }
}
