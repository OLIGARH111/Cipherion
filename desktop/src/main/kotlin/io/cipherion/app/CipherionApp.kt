package io.cipherion.app

import coil3.ImageLoader
import coil3.PlatformContext
import coil3.disk.DiskCache
import coil3.memory.MemoryCache
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade
import io.cipherion.app.data.Repository
import okio.Path.Companion.toOkioPath
import java.io.File

/** Общие объекты приложения, как Application в Android-версии. */
object CipherionApp {
    lateinit var instance: android.content.Context; private set
    lateinit var repo: Repository; private set
    lateinit var images: ImageLoader; private set

    fun init(dataDir: File) {
        instance = android.content.Context(dataDir)
        repo = Repository(instance)
        io.cipherion.app.data.Calls.init(repo)
        // Картинки грузятся тем же клиентом, что и API: с cookie сессии.
        images = ImageLoader.Builder(PlatformContext.INSTANCE)
            .components { add(OkHttpNetworkFetcherFactory(callFactory = { repo.api.client })) }
            .memoryCache { MemoryCache.Builder().maxSizeBytes(96L * 1024 * 1024).build() }
            .diskCache { DiskCache.Builder().directory(File(instance.cacheDir, "images").toOkioPath()).maxSizeBytes(150L * 1024 * 1024).build() }
            .crossfade(true)
            .build()
    }
}
