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
    }

    override fun onCreate() {
        super.onCreate()
        repo = Repository(this)
        // Картинки грузятся тем же клиентом, что и API: с cookie сессии и общим кэшем.
        images = ImageLoader.Builder(this)
            .okHttpClient(repo.api.client)
            .memoryCache { MemoryCache.Builder(this).maxSizePercent(0.2).build() }
            .diskCache { DiskCache.Builder().directory(cacheDir.resolve("images")).maxSizeBytes(150L * 1024 * 1024).build() }
            .respectCacheHeaders(false)
            .crossfade(true)
            .build()
        Notifications.setup(this)
        repo.onIncoming = { chat, message -> Notifications.message(this, chat, message) }
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) { repo.foreground = true; repo.events.start(); repo.events.reconnectNow() }
            override fun onStop(owner: LifecycleOwner) { repo.foreground = false }
        })
        repo.start()
    }
}
