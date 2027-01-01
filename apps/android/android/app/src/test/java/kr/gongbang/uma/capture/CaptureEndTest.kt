package kr.gongbang.uma.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureEndTest {
    @Test
    fun `알림의 중지는 앱에서 멈춘 것과 같게 알리고 버블도 내린다(D493)`() {
        val end = CaptureEnd.asked(fromApp = false)
        assertEquals("stopped", end.reason)
        assertTrue(end.hidesBubble)
    }

    @Test
    fun `앱이 멈추면 버블은 앱이 정한다`() {
        val end = CaptureEnd.asked(fromApp = true)
        assertEquals("stopped", end.reason)
        assertFalse(end.hidesBubble)
    }

    @Test
    fun `시스템이 끊으면 버블을 남겨 공유가 끝났다고 알린다`() {
        assertEquals("ended", CaptureEnd.SYSTEM.reason)
        assertFalse(CaptureEnd.SYSTEM.hidesBubble)
    }

    @Test
    fun `시작하지 못하면 오류로 알린다`() {
        assertEquals("error", CaptureEnd.ERROR.reason)
        assertFalse(CaptureEnd.ERROR.hidesBubble)
    }
}
