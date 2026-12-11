package kr.gongbang.uma

import org.junit.Assert.assertEquals
import org.junit.Test

class PageVisibilityTest {
    @Test
    fun keepsPageVisibleOnlyWhileCapturing() {
        val gone = 8 // View.GONE
        val invisible = 4 // View.INVISIBLE
        assertEquals(PageVisibility.VISIBLE, PageVisibility.effective(gone, keepVisible = true))
        assertEquals(PageVisibility.VISIBLE, PageVisibility.effective(invisible, keepVisible = true))
        assertEquals(gone, PageVisibility.effective(gone, keepVisible = false))
        assertEquals(PageVisibility.VISIBLE, PageVisibility.effective(PageVisibility.VISIBLE, keepVisible = false))
    }
}
