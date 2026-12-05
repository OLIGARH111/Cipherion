package io.cipherion.app.ui

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import io.cipherion.app.CipherionApp
import io.cipherion.app.data.Chat
import io.cipherion.app.data.Member
import io.cipherion.app.data.Message
import io.cipherion.app.data.SendState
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
    private val me = User("me", "alex", "Алекс", null)
    private val anna = User("anna", "anna", "Анна Смирнова", null, online = true)
    private val max = User("max", "max", "Максим", null, lastSeen = now - 20 * 60_000)

    private fun msg(id: String, chat: String, from: User, text: String, ago: Long, enc: Boolean = true, reply: String? = null, reactions: List<Pair<String, Int>> = emptyList(), state: SendState = SendState.SENT) =
        Message(id, chat, from.id, from, "text", text, now - ago, encrypted = enc, replyTo = reply, reactions = reactions, state = state, clientId = id)

    private val chats = listOf(
        Chat("c1", "direct", "Анна Смирнова", null, msg("m9", "c1", anna, "До встречи в 7! 🎉", 60_000), 2, 0, false, true, 0,
            listOf(Member(me, "member", now), Member(anna, "member", now - 120_000)), 2, null, false),
        Chat("c2", "group", "Команда Cipherion", null, msg("g1", "c2", max, "Сборка для Android готова", 15 * 60_000), 12, 1, false, true, 0,
            listOf(Member(me, "owner", now), Member(max, "member", 0)), 8, null, false),
        Chat("c3", "channel", "Новости Cipherion", null, msg("n1", "c3", User("cip", "cipherion", "Cipherion", null, verified = true), "Новогоднее обновление уже доступно", 3 * 3_600_000, enc = false), 0, 0, true, false, 0, emptyList(), 1520, null, false),
        Chat("c4", "saved", "Избранное", null, msg("s1", "c4", me, "Список покупок", 26 * 3_600_000), 0, 0, false, true, 0, listOf(Member(me, "owner", now)), 1, null, false),
        Chat("c5", "direct", "Максим", null, msg("x1", "c5", me, "Окей, договорились", 3 * 86_400_000), 0, 0, false, true, 0,
            listOf(Member(me, "member", now), Member(max, "member", now)), 2, "Скину позже", false),
    )
    private val thread = listOf(
        msg("m1", "c1", anna, "Привет! Как продвигается приложение?", 50 * 60_000),
        msg("m2", "c1", me, "Привет! Нативная версия для Android уже собирается 🚀", 48 * 60_000),
        msg("m3", "c1", me, "Шифрование совместимо с веб-версией", 47 * 60_000, reactions = listOf("🔥" to 1)),
        msg("m4", "c1", anna, "Круто! А звонки будут?", 10 * 60_000, reply = "m3"),
        msg("m5", "c1", me, "Будут, в следующем этапе", 5 * 60_000),
        msg("m9", "c1", anna, "До встречи в 7! 🎉", 60_000),
        msg("m10", "c1", me, "До встречи!", 0, state = SendState.PENDING),
    )

    private fun save(name: String) {
        val dir = System.getenv("SCREENSHOT_DIR") ?: return
        // Рисуем окно в bitmap напрямую: PixelCopy в Robolectric недоступен.
        val view = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        rule.runOnUiThread { view.draw(android.graphics.Canvas(bmp)) }
        File(dir).mkdirs(); File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    fun chatList() {
        CipherionApp.repo.preview(me, chats, mapOf("c1" to thread))
        rule.setContent { CipherionTheme(dark = true) { ChatListScreen(onOpen = {}, sharedText = null, onShareDone = {}) } }
        rule.waitForIdle(); save("chat-list")
    }

    @Test
    fun chat() {
        CipherionApp.repo.preview(me, chats, mapOf("c1" to thread))
        rule.setContent { CipherionTheme(dark = true) { ChatScreen("c1", null, onBack = {}) } }
        rule.waitForIdle(); save("chat")
    }

    @Test
    fun auth() {
        rule.setContent { CipherionTheme(dark = true) { AuthScreen() } }
        rule.waitForIdle(); save("auth")
    }
}
