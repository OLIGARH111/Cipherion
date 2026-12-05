pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        // Зеркало Maven Central от Google: большие файлы Robolectric Maven Central часто отдаёт с ошибкой 429.
        maven("https://maven-central.storage-download.googleapis.com/maven2/") { content { includeGroup("org.robolectric"); includeGroup("io.github.webrtc-sdk") } }
        mavenCentral()
    }
}
rootProject.name = "Cipherion"
include(":app")
