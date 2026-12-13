package io.cipherion.app.data

import android.content.Context
import io.cipherion.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Cache
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, message: String, val need: String? = null) : IOException(message)

/** Cookie-сессия Cipherion хранится только в приватных файлах приложения. */
class SessionCookies(context: Context) : CookieJar {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    private val host = BuildConfig.ORIGIN.toHttpUrl().host

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        if (url.host != host) return
        val e = prefs.edit()
        for (c in cookies) if (c.expiresAt <= System.currentTimeMillis() || c.value.isEmpty()) e.remove(c.name) else e.putString(c.name, c.value)
        e.apply()
    }

    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        if (url.host != host) return emptyList()
        return prefs.all.mapNotNull { (k, v) -> (v as? String)?.let { Cookie.Builder().name(k).value(it).hostOnlyDomain(host).path("/").apply { if (BuildConfig.ORIGIN.startsWith("https")) secure() }.httpOnly().build() } }
    }

    fun hasSession() = prefs.contains("session")
    fun clear() = prefs.edit().clear().apply()

    /** Аккаунты этого телефона: сервер ставит cookie session_<id без дефисов> для каждого (accounts.js). */
    fun accountKeys(): List<String> = prefs.all.keys.filter { Regex("^session_[a-f0-9]{32}$").matches(it) }
    private fun keyOf(user: String) = "session_" + user.replace("-", "")
    fun hasAccount(user: String) = prefs.contains(keyOf(user))
    /** Сделать аккаунт текущим: его токен становится cookie session. */
    fun useAccount(user: String): Boolean {
        val token = prefs.getString(keyOf(user), null) ?: return false
        prefs.edit().putString("session", token).commit(); return true
    }
    fun useAccountKey(key: String): Boolean {
        val token = prefs.getString(key, null) ?: return false
        prefs.edit().putString("session", token).commit(); return true
    }
    /** Перед входом в ещё один аккаунт: текущий остаётся в session_<id>, сама session убирается. */
    fun detachCurrent() { prefs.edit().remove("session").commit() }
}

class Api(context: Context) {
    val origin = BuildConfig.ORIGIN
    val cookies = SessionCookies(context)
    private val json = "application/json; charset=utf-8".toMediaType()

    val client: OkHttpClient = OkHttpClient.Builder()
        .cookieJar(cookies)
        .cache(Cache(File(context.cacheDir, "http"), 200L * 1024 * 1024))
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .addInterceptor { chain ->
            chain.proceed(chain.request().newBuilder().header("User-Agent", "Cipherion Desktop/${BuildConfig.VERSION_NAME}").build())
        }
        .build()

    /** Отдельный клиент для потока событий: без тайм-аута чтения, сервер шлёт пульс раз в 20 секунд. */
    val streamClient: OkHttpClient = client.newBuilder().cache(null).readTimeout(70, TimeUnit.SECONDS).build()

    /** Заголовки для проигрывателей Android, которые сами ходят в сеть (MediaMetadataRetriever и т. п.). */
    fun authHeaders(url: String): Map<String, String> {
        val cookie = url.toHttpUrlOrNull()?.let { u -> cookies.loadForRequest(u).joinToString("; ") { it.name + "=" + it.value } }.orEmpty()
        return buildMap { if (cookie.isNotEmpty()) put("Cookie", cookie); put("User-Agent", "Cipherion Desktop/${BuildConfig.VERSION_NAME}") }
    }

    fun url(path: String) = origin + (if (path.startsWith("/api")) path else "/api$path")
    fun mediaUrl(id: String, preview: Boolean = true) = origin + "/api/media/" + java.net.URLEncoder.encode(id, "UTF-8") + if (preview) "?preview=1" else ""

    suspend fun call(path: String, method: String = "GET", body: JSONObject? = null): Any? = withContext(Dispatchers.IO) {
        val builder = Request.Builder().url(url(path)).header("Accept", "application/json")
        val rb = body?.toString()?.toRequestBody(json) ?: if (method == "GET" || method == "HEAD") null else "{}".toRequestBody(json)
        builder.method(method, rb)
        client.newCall(builder.build()).execute().use { res ->
            val text = res.body?.string().orEmpty()
            val parsed: Any? = when {
                text.isBlank() -> null
                text.trimStart().startsWith("[") -> JSONArray(text)
                text.trimStart().startsWith("{") -> JSONObject(text)
                else -> text
            }
            if (!res.isSuccessful) {
                val o = parsed as? JSONObject
                throw ApiException(res.code, o?.optString("error")?.ifBlank { null } ?: "Ошибка сервера (${res.code})", o?.optString("need")?.ifBlank { null })
            }
            parsed
        }
    }

    suspend fun obj(path: String, method: String = "GET", body: JSONObject? = null) = call(path, method, body) as? JSONObject ?: JSONObject()
    suspend fun arr(path: String) = call(path) as? JSONArray ?: JSONArray()
}
