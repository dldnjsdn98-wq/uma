package kr.gongbang.uma.overlay

import android.content.SharedPreferences
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayPrefsTest {
    /** 메모리에만 두는 저장소. 이 시험이 쓰는 것만 만든다 */
    private class Fake(val map: MutableMap<String, Any?> = mutableMapOf()) : SharedPreferences, SharedPreferences.Editor {
        override fun getAll() = map
        override fun contains(key: String) = key in map
        override fun getFloat(key: String, d: Float) = map[key] as Float? ?: d
        override fun getBoolean(key: String, d: Boolean) = map[key] as Boolean? ?: d
        override fun getString(key: String, d: String?) = map[key] as String? ?: d
        override fun edit() = this
        override fun putFloat(key: String, v: Float) = also { map[key] = v }
        override fun putBoolean(key: String, v: Boolean) = also { map[key] = v }
        override fun putString(key: String, v: String?) = also { map[key] = v }
        override fun apply() = Unit
        override fun commit() = true
        override fun getInt(key: String, d: Int) = TODO()
        override fun getLong(key: String, d: Long) = TODO()
        override fun getStringSet(key: String, d: MutableSet<String>?) = TODO()
        override fun putInt(key: String, v: Int) = TODO()
        override fun putLong(key: String, v: Long) = TODO()
        override fun putStringSet(key: String, v: MutableSet<String>?) = TODO()
        override fun remove(key: String) = TODO()
        override fun clear() = TODO()
        override fun registerOnSharedPreferenceChangeListener(l: SharedPreferences.OnSharedPreferenceChangeListener?) = TODO()
        override fun unregisterOnSharedPreferenceChangeListener(l: SharedPreferences.OnSharedPreferenceChangeListener?) = TODO()
    }

    private fun OverlayPrefs.folded() = at(904, 2316)
    private fun OverlayPrefs.unfolded() = at(1812, 2176)

    @Test
    fun `접은 화면과 펼친 화면의 자리를 따로 기억하고, 다시 켜도 남는다`() {
        val store = Fake()
        val p = OverlayPrefs(store)
        p.folded().run { bubbleX = 0f; bubbleY = 0.8f; panelX = 0.1f; panelY = 0.2f }
        assertFalse(p.unfolded().panelPlaced)
        assertEquals(1f, p.unfolded().bubbleX)
        p.unfolded().bubbleY = 0.6f
        val again = OverlayPrefs(store)
        assertEquals(0.8f, again.folded().bubbleY)
        assertEquals(0.6f, again.unfolded().bubbleY)
        assertTrue(again.folded().panelPlaced)
        assertFalse(again.unfolded().panelPlaced)
    }

    @Test
    fun `옛 값은 접은 화면과 펼친 화면 모두 그대로 쓰고, 그 뒤에 따로 바뀐다`() {
        val store = Fake(mutableMapOf("bubbleX" to 0f, "bubbleY" to 0.5f, "panelX" to 0.3f, "panelY" to 0.4f))
        val p = OverlayPrefs(store)
        for (s in listOf(p.folded(), p.unfolded())) {
            assertEquals(0.5f, s.bubbleY)
            assertEquals(0.3f, s.panelX)
            assertEquals(0.86f, s.panelW) // 옮기기만 해서 크기가 없던 사용자
            assertTrue(s.panelPlaced)
        }
        p.folded().bubbleY = 0.9f
        assertEquals(0.5f, OverlayPrefs(store).unfolded().bubbleY)
    }

    @Test
    fun `회전하면 같은 자리를 쓴다`() {
        val p = OverlayPrefs(Fake())
        for ((w, h) in listOf(1080 to 2400, 1812 to 2176, 1904 to 3040)) {
            p.at(w, h).bubbleY = w / 10000f
            assertEquals(w / 10000f, p.at(h, w).bubbleY)
        }
    }
}
