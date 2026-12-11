package kr.gongbang.uma.capture

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureNotificationTest {
    @Test
    fun `버블이 꺼져 있고 권한이 있을 때만 버블 띄우기 단추를 보인다`() {
        assertTrue(CaptureNotification.showBubbleAction(bubbleShown = false, overlayPermitted = true))
        assertFalse(CaptureNotification.showBubbleAction(bubbleShown = true, overlayPermitted = true))
        assertFalse(CaptureNotification.showBubbleAction(bubbleShown = false, overlayPermitted = false))
    }
}
