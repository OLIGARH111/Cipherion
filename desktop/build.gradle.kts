// Cipherion для компьютера: нативное приложение на Kotlin + Compose Desktop.
// Слой данных, шифрование и большая часть экранов — общие с Android-версией.
plugins {
    kotlin("jvm") version "2.2.20"
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.20"
    id("org.jetbrains.compose") version "1.9.3"
}

val origin = (findProperty("cipherionOrigin") ?: "https://cipherion-messenger.onrender.com").toString().trimEnd('/')
val appVersion = (findProperty("cipherionVersion") ?: "1.0.0").toString()
// -Ptarget=windows собирает приложение с графикой (Skia) для Windows, иначе — для этой системы.
val target = (findProperty("target") ?: "current").toString()

group = "io.cipherion"
version = appVersion

dependencies {
    implementation(
        when (target) {
            "windows" -> compose.desktop.windows_x64
            "linux" -> compose.desktop.linux_x64
            else -> compose.desktop.currentOs
        }
    )
    implementation(compose.material3)
    implementation(compose.materialIconsExtended)
    implementation(compose.components.resources)
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-swing:1.10.2")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.json:json:20240303")
    implementation("io.coil-kt.coil3:coil-compose:3.3.0")
    implementation("io.coil-kt.coil3:coil-network-okhttp:3.3.0")
    implementation("com.google.zxing:core:3.5.3")
    // Настоящее размытие фона под стеклом (backdrop blur) — шапка и поле ввода над лентой.
    implementation("dev.chrisbanes.haze:haze:1.7.0")
    // Видео и звук (проигрывание, запись кружков и голосовых) — FFmpeg; звонки — WebRTC.
    val natives = when (target) {
        "windows" -> "windows-x86_64"
        "linux" -> "linux-x86_64"
        else -> System.getProperty("os.name").lowercase().let { if (it.contains("win")) "windows-x86_64" else if (it.contains("mac")) "macosx-x86_64" else "linux-x86_64" }
    }
    implementation("org.bytedeco:javacv:1.5.14") { isTransitive = false }
    implementation("org.bytedeco:javacpp:1.5.14") { isTransitive = false }
    implementation("org.bytedeco:ffmpeg:8.1.2-1.5.14") { isTransitive = false }
    runtimeOnly("org.bytedeco:javacpp:1.5.14:$natives") { isTransitive = false }
    runtimeOnly("org.bytedeco:ffmpeg:8.1.2-1.5.14:$natives") { isTransitive = false }
    implementation("dev.onvoid.webrtc:webrtc-java:1.0.2")
    runtimeOnly("dev.onvoid.webrtc:webrtc-java:1.0.2:$natives")
    testImplementation(kotlin("test"))
    testImplementation("junit:junit:4.13.2")
}

kotlin { jvmToolchain(21) }

val generateBuildConfig by tasks.registering {
    val out = layout.buildDirectory.dir("generated/buildconfig")
    inputs.property("origin", origin); inputs.property("version", appVersion)
    outputs.dir(out)
    doLast {
        val f = out.get().file("io/cipherion/app/BuildConfig.kt").asFile
        f.parentFile.mkdirs()
        f.writeText("package io.cipherion.app\n\nobject BuildConfig {\n    /** Сервер Cipherion; для проверки можно задать -Dcipherion.origin=... */\n    val ORIGIN: String = System.getProperty(\"cipherion.origin\") ?: \"$origin\"\n    const val VERSION_NAME = \"$appVersion\"\n    const val DEBUG = false\n}\n")
    }
}
sourceSets.main { kotlin.srcDir(generateBuildConfig) }

compose.desktop {
    application {
        mainClass = "io.cipherion.desktop.MainKt"
        jvmArgs += listOf("-Xss2m", "-XX:+UseSerialGC", "-Xmx512m", "-Dfile.encoding=UTF-8")
    }
}

// Все jar-файлы приложения в одну папку: из неё собирается установщик (packaging/windows).
val appJars by tasks.registering(Sync::class) {
    from(tasks.jar)
    from(configurations.runtimeClasspath)
    into(layout.buildDirectory.dir("app-jars"))
}
