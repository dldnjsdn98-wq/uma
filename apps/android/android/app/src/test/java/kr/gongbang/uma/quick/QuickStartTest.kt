package kr.gongbang.uma.quick

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class QuickStartTest {
    @Test
    fun opensPanelOnlyWhenReadingAndBubbleShows() {
        assertEquals(QuickStart.Action.OPEN_PANEL, QuickStart.decide(true) { true })
        assertEquals(QuickStart.Action.CONNECT, QuickStart.decide(true) { false })
        var asked = false
        assertEquals(QuickStart.Action.CONNECT, QuickStart.decide(false) { true.also { asked = true } })
        assertFalse(asked) // 연결 전에는 버블을 띄우지 않는다
    }

    @Test
    fun requestIsTakenOnce() {
        assertFalse(QuickStart.take())
        QuickStart.request()
        QuickStart.request()
        assertTrue(QuickStart.waiting)
        assertTrue(QuickStart.take())
        assertFalse(QuickStart.waiting)
        assertFalse(QuickStart.take())
    }
}
