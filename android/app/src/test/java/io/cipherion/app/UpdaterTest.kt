package io.cipherion.app

import io.cipherion.app.ui.Updater
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdaterTest {
    @Test fun comparesVersionsNumerically() {
        assertTrue(Updater.newer("1.10", "1.9"))
        assertTrue(Updater.newer("1.2", "1.1"))
        assertTrue(Updater.newer("2.0", "1.99.9"))
        assertFalse(Updater.newer("1.1", "1.1"))
        assertFalse(Updater.newer("1.1", "1.1.0"))
        assertFalse(Updater.newer("1.0", "1.1"))
    }

    @Test fun picksNewestAndroidReleaseWithApk() {
        val json = JSONArray("""[
          {"tag_name":"android-latest","assets":[{"name":"Cipherion.apk","browser_download_url":"x","size":1}]},
          {"tag_name":"android-v1.3","prerelease":true,"assets":[{"name":"a.apk","browser_download_url":"p","size":1}]},
          {"tag_name":"android-v1.10","body":"Новое","assets":[{"name":"Cipherion-Android-1.10.apk","browser_download_url":"https://e/1.10.apk","size":5}]},
          {"tag_name":"android-v1.9","assets":[{"name":"Cipherion-Android-1.9.apk","browser_download_url":"https://e/1.9.apk","size":5}]},
          {"tag_name":"android-v2.0","assets":[]}
        ]""")
        val r = Updater.pick(json)!!
        assertEquals("1.10", r.version)
        assertEquals("https://e/1.10.apk", r.url)
        assertEquals("Новое", r.notes)
        assertNull(Updater.pick(JSONArray("[]")))
    }
}
