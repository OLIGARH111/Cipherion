package io.cipherion.app

import android.app.Application
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import coil.ImageLoader
import coil.disk.DiskCache
import coil.memory.MemoryCache
import io.cipherion.app.data.Repository

class CipherionApp : Application() {
    companion object {
        lateinit var repo: Repository; private set
        lateinit var images: ImageLoader; private set
        lateinit var instance: CipherionApp; private set
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        repo = Repository(this)
        // Картинки грузятся тем же клиентом, что и API: с cookie сессии и общим кэшем.
        images = ImageLoader.Builder(this)
            .okHttpClient(repo.api.client)
            .memoryCache { MemoryCache.Builder(this).maxSizePercent(0.2).build() }
            .diskCache { DiskCache.Builder().directory(cacheDir.resolve("images")).maxSizeBytes(150L * 1024 * 1024).build() }
            .respectCacheHeaders(false)
            .components {
                add(coil.decode.SvgDecoder.Factory())
                add(if (android.os.Build.VERSION.SDK_INT >= 28) coil.decode.ImageDecoderDecoder.Factory() else coil.decode.GifDecoder.Factory())
            }
            .crossfade(true)
            .build()
        Notifications.setup(this)
        io.cipherion.app.data.KeepAliveService.start(this)
        repo.onIncoming = { chat, message -> Notifications.message(this, chat, message) }
        io.cipherion.app.data.Calls.init(this, repo)
        io.cipherion.app.data.Calls.onEnded = { text -> Notifications.clearCall(this); android.widget.Toast.makeText(this, text, android.widget.Toast.LENGTH_SHORT).show() }
        io.cipherion.app.data.Calls.onIncoming = { c -> if (!repo.foreground) Notifications.incomingCall(this, c.optString("id"), repo.chats.value.firstOrNull { it.id == c.optString("chat") }?.title ?: c.optString("name"), c.optBoolean("video")) }
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) { io.cipherion.app.ui.Passcode.onForeground(this@CipherionApp); repo.foreground = true; repo.events.start(); repo.events.reconnectNow() }
            override fun onStop(owner: LifecycleOwner) { repo.foreground = false; io.cipherion.app.ui.Passcode.onBackground() }
        })
        repo.start()
        io.cipherion.app.widget.Widgets.start(this, repo.chats)
    }
}
