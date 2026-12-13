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

    @Test fun picksNewestDesktopReleaseWithExe() {
        val json = JSONArray("""[
          {"tag_name":"android-v9.0","assets":[{"name":"Cipherion-Android-9.0.apk","browser_download_url":"a","size":1}]},
          {"tag_name":"desktop-v1.3","prerelease":true,"assets":[{"name":"Cipherion-Setup-1.3.exe","browser_download_url":"p","size":1}]},
          {"tag_name":"desktop-v1.10","body":"Новое","assets":[{"name":"Cipherion-Setup-1.10.exe","browser_download_url":"https://e/1.10.exe","size":5,"digest":"sha256:ABCDEF0123456789abcdef0123456789abcdef0123456789abcdef0123456789"}]},
          {"tag_name":"desktop-v1.9","assets":[{"name":"Cipherion-Setup-1.9.exe","browser_download_url":"https://e/1.9.exe","size":5}]},
          {"tag_name":"desktop-v2.0","assets":[]}
        ]""")
        val r = Updater.pick(json)!!
        assertEquals("1.10", r.version)
        assertEquals("https://e/1.10.exe", r.url)
        assertEquals("Новое", r.notes)
        assertEquals("abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789", r.sha256)
        assertNull(Updater.pick(JSONArray("[]")))
    }
}
