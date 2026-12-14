import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

val origin = (findProperty("cipherionOrigin") ?: "https://cipherion-messenger.onrender.com").toString().trimEnd('/')
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties"); if (f.exists()) f.inputStream().use { load(it) }
}
fun signing(env: String, key: String): String? = System.getenv(env) ?: keystoreProps.getProperty(key)
val storePath = signing("CIPHERION_KEYSTORE_FILE", "storeFile")

android {
    namespace = "io.cipherion.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.cipherion.app"
        minSdk = 26
        targetSdk = 35
        versionCode = (findProperty("cipherionVersionCode") ?: "1").toString().toInt()
        versionName = (findProperty("cipherionVersionName") ?: "0.2.0").toString()
        buildConfigField("String", "ORIGIN", "\"$origin\"")
        manifestPlaceholders["originHost"] = origin.substringAfter("://").substringBefore("/").substringBefore(":")
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        // Звонки (WebRTC) несут нативную библиотеку: только ARM — это почти все телефоны, APK меньше вдвое.
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }

    signingConfigs {
        create("release") {
            if (storePath != null) {
                storeFile = file(storePath)
                storePassword = signing("CIPHERION_KEYSTORE_PASSWORD", "storePassword")
                keyAlias = signing("CIPHERION_KEY_ALIAS", "keyAlias")
                keyPassword = signing("CIPHERION_KEY_PASSWORD", "keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = if (storePath != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }
    lint { abortOnError = false }
    testOptions {
        unitTests {
            isIncludeAndroidResources = true
            // Зеркало для больших файлов Robolectric, если Maven Central ограничивает скачивание (429).
            all { t -> System.getenv("ROBOLECTRIC_REPO")?.let { t.systemProperty("robolectric.dependency.repo.url", it) } }
        }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-process:2.8.7")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("io.coil-kt:coil-compose:2.7.0")
    // Стикеры Cipherion — SVG, загруженные анимации — GIF/WebP.
    implementation("io.coil-kt:coil-svg:2.7.0")
    implementation("io.coil-kt:coil-gif:2.7.0")
    // Размытие того, что под стеклом (backdrop-filter: blur на сайте); до Android 12 — полупрозрачная заливка.
    implementation("dev.chrisbanes.haze:haze:1.1.1")
    implementation("androidx.glance:glance-appwidget:1.1.1")
    val camerax = "1.4.1"
    implementation("androidx.camera:camera-camera2:$camerax")
    implementation("androidx.camera:camera-lifecycle:$camerax")
    implementation("androidx.camera:camera-video:$camerax")
    implementation("androidx.camera:camera-view:$camerax")
    // WebRTC для звонков — та же технология, что в браузере, совместима с public/calls.js и сервером звонков.
    implementation("io.github.webrtc-sdk:android:125.6422.06")
    // Вход по QR-коду (рисуем код) и по ключу доступа (passkey через Credential Manager).
    implementation("com.google.zxing:core:3.5.3")
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.compose.ui:ui-tooling-preview")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    testImplementation("org.robolectric:robolectric:4.14.1")
    testImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
