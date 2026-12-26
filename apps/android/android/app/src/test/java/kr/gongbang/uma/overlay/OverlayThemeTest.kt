package kr.gongbang.uma.overlay

import android.content.res.Configuration
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayThemeTest {
    private val night = Configuration.UI_MODE_TYPE_NORMAL or Configuration.UI_MODE_NIGHT_YES
    private val day = Configuration.UI_MODE_TYPE_NORMAL or Configuration.UI_MODE_NIGHT_NO

    @Test
    fun `시스템을 따르면 지금 설정의 밝기다`() {
        for (mode in listOf("system", null, "모르는 값")) {
            assertTrue(OverlayTheme.isDark(mode, night))
            assertFalse(OverlayTheme.isDark(mode, day))
        }
    }

    @Test
    fun `앱 설정에서 고정한 값이 시스템을 이긴다`() {
        assertFalse(OverlayTheme.isDark("light", night))
        assertTrue(OverlayTheme.isDark("dark", day))
    }
}
