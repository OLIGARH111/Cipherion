package io.cipherion.desktop

import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket

/** Одна копия приложения: второй запуск просит первую показать окно и закрывается. */
object SingleInstance {
    private var server: ServerSocket? = null
    private var portFile: File? = null

    fun acquire(dir: File, onShow: () -> Unit): Boolean {
        val f = File(dir, "instance.port"); portFile = f
        f.takeIf { it.exists() }?.readText()?.trim()?.toIntOrNull()?.let { port ->
            val ok = runCatching { Socket(InetAddress.getLoopbackAddress(), port).use { it.soTimeout = 1500; it.getOutputStream().write("show\n".toByteArray()); it.getInputStream().read() == 'k'.code } }.getOrDefault(false)
            if (ok) return false
        }
        val s = ServerSocket(0, 5, InetAddress.getLoopbackAddress()); server = s
        f.writeText(s.localPort.toString())
        Thread {
            while (!s.isClosed) {
                val c = runCatching { s.accept() }.getOrNull() ?: break
                runCatching { c.use { val line = it.getInputStream().bufferedReader().readLine(); if (line == "show") { it.getOutputStream().write('k'.code); java.awt.EventQueue.invokeLater(onShow) } } }
            }
        }.apply { isDaemon = true; name = "single-instance"; start() }
        return true
    }

    fun release() { runCatching { server?.close() }; runCatching { portFile?.delete() } }
}
