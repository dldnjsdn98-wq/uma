package kr.gongbang.uma.capture

import kr.gongbang.uma.capture.CaptureNotification.BubbleAction
import org.junit.Assert.assertEquals
import org.junit.Test

class CaptureNotificationTest {
    @Test
    fun bubbleButtonShowsWhenHiddenAndHidesWhenShown() {
        assertEquals(BubbleAction.SHOW, CaptureNotification.bubbleAction(bubbleShown = false, overlayPermitted = true))
        assertEquals(BubbleAction.HIDE, CaptureNotification.bubbleAction(bubbleShown = true, overlayPermitted = true))
        assertEquals(BubbleAction.NONE, CaptureNotification.bubbleAction(bubbleShown = false, overlayPermitted = false))
    }
}
