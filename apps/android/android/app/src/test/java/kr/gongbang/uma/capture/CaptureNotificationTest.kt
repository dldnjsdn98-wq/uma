package kr.gongbang.uma.capture

import kr.gongbang.uma.capture.CaptureNotification.BubbleAction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureNotificationTest {
    @Test
    fun bubbleButtonShowsWhenHiddenAndHidesWhenShown() {
        assertEquals(BubbleAction.SHOW, CaptureNotification.bubbleAction(bubbleShown = false, overlayPermitted = true))
        assertEquals(BubbleAction.HIDE, CaptureNotification.bubbleAction(bubbleShown = true, overlayPermitted = true))
        assertEquals(BubbleAction.NONE, CaptureNotification.bubbleAction(bubbleShown = false, overlayPermitted = false))
    }

    private val notice = CaptureNotice()

    @Test
    fun `공유하는 동안에만 알림을 다시 그린다(D490)`() {
        assertFalse(notice.canRefresh(0))
        assertFalse(notice.canRefresh(1))
        notice.raised(1)
        assertTrue(notice.canRefresh(1))
        // 멈추기 시작하면 서비스가 아직 살아 있어도 그리지 않는다
        notice.ending(1)
        assertFalse(notice.canRefresh(1))
    }

    @Test
    fun `서비스가 끝나면 알림을 지운다`() {
        notice.raised(1)
        notice.ending(1)
        assertTrue(notice.closed(1))
        assertFalse(notice.canRefresh(1))
        // 알림을 띄우기 전에 시작하지 못한 공유
        assertTrue(notice.closed(2))
    }

    @Test
    fun `바로 뒤에 시작한 공유의 알림은 앞 공유의 끝이 건드리지 않는다`() {
        notice.raised(1)
        notice.ending(1)
        notice.raised(2)
        notice.ending(1)
        assertFalse(notice.closed(1))
        assertTrue(notice.canRefresh(2))
        assertTrue(notice.closed(2))
    }

    @Test
    fun `맡은 공유가 없는데 단추가 눌리면 남은 알림을 지운다`() {
        assertTrue(notice.closed(0))
        notice.raised(3)
        assertFalse(notice.closed(0))
        assertTrue(notice.canRefresh(3))
    }
}
