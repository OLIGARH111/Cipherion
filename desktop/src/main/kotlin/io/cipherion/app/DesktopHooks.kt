package io.cipherion.app

/** Действия окна, которые общий код вызывает вместо системных функций Android. */
object DesktopHooks {
    @Volatile var minimize: () -> Unit = {}
    @Volatile var quit: () -> Unit = { kotlin.system.exitProcess(0) }
}
