package kr.gongbang.uma.overlay

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayKeepAliveTest {
    @Test
    fun runsOnlyWhileBubbleIsShownWithoutCapture() {
        assertTrue(OverlayKeepAlive.shouldRun(bubbleShown = true, capturing = false))
        // 캡처 중에는 캡처 서비스가 지킨다(알림 둘 방지)
        assertFalse(OverlayKeepAlive.shouldRun(bubbleShown = true, capturing = true))
        assertFalse(OverlayKeepAlive.shouldRun(bubbleShown = false, capturing = false))
        assertFalse(OverlayKeepAlive.shouldRun(bubbleShown = false, capturing = true))
    }
}
