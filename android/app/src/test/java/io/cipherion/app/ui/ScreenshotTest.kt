package io.cipherion.app.ui

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Member
import io.cipherion.app.data.Message
import io.cipherion.app.data.Poll
import io.cipherion.app.data.SendState
import io.cipherion.app.data.Story
import io.cipherion.app.data.StoryEvent
import io.cipherion.app.data.User
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** Снимки экранов на JVM (без эмулятора). Папка задаётся SCREENSHOT_DIR; без неё снимки не сохраняются. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w411dp-h891dp-night-xxhdpi")
class ScreenshotTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private val now = System.currentTimeMillis()
    private val me = User("me", "alex", "Алекс", null, vip = true, vipBadge = "💎")
    private val anna = User("anna", "anna", "Анна Смирнова", null, online = true, vip = true, vipBadge = "✦")
    private val max = User("max", "max", "Максим", null, lastSeen = now - 20 * 60_000)

    private fun msg(id: String, chat: String, from: User, text: String, ago: Long, enc: Boolean = true, reply: String? = null, reactions: List<Pair<String, Int>> = emptyList(), state: SendState = SendState.SENT) =
        Message(id, chat, from.id, from, "text", text, now - ago, encrypted = enc, replyTo = reply, reactions = reactions, state = state, clientId = id)

    private val cip = User("cip", "cipherion", "Cipherion", null, verified = true)

    // Те же данные, что в демо веб-версии (scratch seed), чтобы снимки можно было сравнить рядом.
    private val chats = listOf(
        Chat("c5", "direct", "Максим", null, msg("x1", "c5", me, "Окей, договорились", 60_000), 1, 0, false, true, 0,
            listOf(Member(me, "member", now), Member(max, "member", 0)), 2, null, false),
        Chat("c2", "group", "Команда Cipherion", null, msg("g1", "c2", anna, "Сборка для Android готова", 90_000), 2, 0, false, true, 0,
            listOf(Member(me, "owner", now), Member(anna, "member", 0), Member(max, "member", 0)), 3, null, false),
        Chat("c1", "direct", "Анна Смирнова", null, msg("m9", "c1", anna, "До встречи в 7! 🎉", 120_000), 3, 0, false, true, 0,
            listOf(Member(me, "member", now - 600_000), Member(anna, "member", now)), 2, null, false, vipBadge = "✦"),
        Chat("c3", "direct", "Cipherion", null, msg("n1", "c3", cip, "Добро пожаловать в Cipherion! 👋 Это официальный канал новостей", 150_000, enc = false), 1, 0, false, true, 0,
            listOf(Member(me, "member", 0), Member(cip, "member", now)), 2, null, true),
    )
    private val thread = listOf(
        msg("m1", "c1", anna, "Привет! Как продвигается приложение?", 50 * 60_000),
        msg("m2", "c1", me, "Привет! Нативная версия для Android уже собирается 🚀", 48 * 60_000),
        msg("m3", "c1", me, "Шифрование совместимо с веб-версией", 47 * 60_000),
        msg("m4", "c1", anna, "Круто! А звонки будут?", 10 * 60_000, reply = "m2", reactions = listOf("🔥" to 1)),
        msg("m5", "c1", me, "Будут, в следующем этапе", 5 * 60_000),
        msg("m9", "c1", anna, "До встречи в 7! 🎉", 120_000),
    )
    private val group = listOf(
        msg("g0", "c2", anna, "Собираемся в субботу — проголосуйте 👇", 40 * 60_000),
        Message("g2", "c2", anna.id, anna, "poll", "Где встречаемся?", now - 39 * 60_000, encrypted = true, clientId = "g2",
            poll = Poll(listOf("Кофейня у парка", "Коворкинг", "Онлайн"), mapOf(0 to 2, 1 to 1), listOf(0), "", "", false, false, true, false, 0, true, true, true, 3, null, null, false, false, emptyMap())),
        msg("g3", "c2", max, "Я за кофейню ☕", 30 * 60_000),
        Message("g4", "c2", me.id, me, "location", "{\"lat\":55.75222,\"lng\":37.61556,\"acc\":12}", now - 20 * 60_000, encrypted = true, clientId = "g4"),
        msg("g5", "c2", anna, "Сборка для Android готова", 90_000),
    )
    private val stories = listOf(Story("st1", cip, "text", null, "Новогоднее обновление", "#153d32", "#ffffff", now - 3_600_000, viewed = false, own = false))
    private val event = StoryEvent("Новый год", "🎄", "")

    private fun save(name: String) {
        val dir = System.getenv("SCREENSHOT_DIR") ?: return
        // Рисуем окно в bitmap напрямую: PixelCopy в Robolectric недоступен.
        val view = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        rule.runOnUiThread { view.draw(android.graphics.Canvas(bmp)) }
        File(dir).mkdirs(); File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    fun userProfile() {
        CipherionApp.repo.preview(me, chats, mapOf("c1" to thread), stories, event)
        val data = org.json.JSONObject().put("vip", true).put("bio", "Наша машина проедет мимо").put("profile", org.json.JSONObject()
            .put("background", "Emerald").put("accent", "#83d9b5").put("nameColor", "#b8f9dc").put("status", "🎧 Слушаю музыку").put("frame", "Emerald")
            .put("patternEmoji", org.json.JSONArray(listOf("✨", "⭐", "🌙"))).put("description", "Наша машина проедет мимо\nНаша машина неуловима"))
        val chat = chats[2]
        rule.setContent { CipherionTheme(dark = true) { ProfilePanel(chat, me.id, anna, data, 0, 0, false,
            roundActions(chat, anna, {}, {}, {}, {}, {}), emptyList(), {}, {}, {}, { _, _ -> }, {}) } }
        rule.waitForIdle(); save("profile-user")
    }

    @Test
    fun channelProfile() {
        val channel = Chat("ch", "channel", "Серафим Миронов", null, null, 0, 0, false, true, 0, listOf(Member(me, "owner", now)), 11, null, false, about = "Основатель Cipherion, создатель Cypher", myRole = "owner")
        CipherionApp.repo.preview(me, chats + channel, emptyMap(), stories, event)
        rule.setContent { CipherionTheme(dark = true) { ProfilePanel(channel, me.id, null, null, 1, 0, true,
            roundActions(channel, null, {}, {}, {}, null, {}), emptyList(), {}, {}, {}, { _, _ -> }, {}) } }
        rule.waitForIdle(); save("profile-channel")
    }

    @Test
    fun chatList() {
        CipherionApp.repo.preview(me, chats, mapOf("c1" to thread), stories, event)
        rule.setContent { CipherionTheme(dark = true) { ChatListScreen(onOpen = {}, sharedText = null, onShareDone = {}) } }
        rule.waitForIdle(); save("chat-list")
    }

    @Test
    fun chat() {
        CipherionApp.repo.preview(me, chats, mapOf("c1" to thread), stories, event)
        rule.setContent { CipherionTheme(dark = true) { ChatScreen("c1", null, onBack = {}) } }
        rule.waitForIdle(); save("chat")
    }

    @Test
    fun groupChat() {
        CipherionApp.repo.preview(me, chats, mapOf("c2" to group), stories, event)
        rule.setContent { CipherionTheme(dark = true) { ChatScreen("c2", null, onBack = {}) } }
        rule.waitForIdle(); save("chat-group")
    }

    @Test
    fun settings() {
        CipherionApp.repo.preview(me.copy(bio = "Пишу нативный клиент Cipherion"), chats, emptyMap())
        rule.setContent { CipherionTheme(dark = true) { androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.ambient(LocalCipher.current)) { SettingsTab() } } }
        rule.waitForIdle(); save("settings")
    }

    @Test
    fun pollEditor() {
        CipherionApp.repo.preview(me, chats, mapOf("c2" to group))
        rule.setContent { CipherionTheme(dark = true) { PollEditor("c2") {} } }
        rule.waitForIdle(); save("poll-editor")
    }

    @Test
    fun auth() {
        rule.setContent { CipherionTheme(dark = true) { AuthScreen() } }
        rule.waitForIdle(); save("auth")
    }

    private val folderSettings = org.json.JSONObject("""{"theme":"Океан","wallpaper":{"kind":"preset","id":"cosmos","dim":0.2},"folders":[{"id":"f1","title":"Личные","emoji":"👤","types":["direct"],"chats":[],"exclude":[]},{"id":"f2","title":"Группы","emoji":"👥","types":["group"],"chats":[],"exclude":[]}]}""")

    @Test
    fun vividTheme() {
        CipherionApp.repo.preview(me, chats, mapOf("c1" to thread), stories, event, folderSettings)
        rule.setContent { CipherionTheme(themeColors(folderSettings)) { ChatScreen("c1", null, onBack = {}) } }
        rule.waitForIdle(); save("theme-ocean-chat")
    }

    @Test
    fun folderTabs() {
        CipherionApp.repo.preview(me, chats, mapOf("c1" to thread), stories, event, folderSettings)
        rule.setContent { CipherionTheme(themeColors(folderSettings)) { ChatListScreen(onOpen = {}, sharedText = null, onShareDone = {}) } }
        rule.waitForIdle(); save("chat-list-folders")
    }

    @Test
    fun appearance() {
        CipherionApp.repo.preview(me, chats, emptyMap(), settings = org.json.JSONObject("""{"theme":"Галактика"}"""))
        rule.setContent { CipherionTheme(themeColors(org.json.JSONObject("""{"theme":"Галактика"}"""))) { SettingsSection("appearance") {} } }
        rule.waitForIdle(); save("settings-appearance")
    }

    @Test
    fun foldersPage() {
        CipherionApp.repo.preview(me, chats, emptyMap(), settings = folderSettings)
        rule.setContent { CipherionTheme(dark = true) { SettingsSection("folders") {} } }
        rule.waitForIdle(); save("settings-folders")
    }

    @Test
    fun wallpapers() {
        CipherionApp.repo.preview(me, chats, emptyMap(), settings = folderSettings)
        rule.setContent { CipherionTheme(dark = true) { SettingsSection("wallpapers") {} } }
        rule.waitForIdle(); save("settings-wallpapers")
    }

    @Test
    fun wallpaperArt() {
        val dir = System.getenv("SCREENSHOT_DIR") ?: return
        // Те же узоры, что wallpaperSVG() на сайте: по картинке на каждый системный набор.
        listOf("aurora", "emerald", "sunset", "cosmos", "peach", "lagoon", "city", "crystal", "lavender", "desert", "neon", "mint").forEach { id ->
            val spec = wallpaperSpec(org.json.JSONObject().put("kind", "preset").put("id", id))!!
            File(dir).mkdirs(); File(dir, "wp-$id.png").outputStream().use { renderWallpaper(spec, 300).compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
    }
}
