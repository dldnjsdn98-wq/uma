package kr.gongbang.uma.capture

import kr.gongbang.uma.capture.OverlayOcclusion.Box
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CaptureViewTest {
    @Test
    fun `자르지 않은 프레임은 화면 비율 그대로`() {
        val v = CaptureView(1440, 3200, 720, 1600, null)
        assertEquals(Box(144, 320, 720, 640), v.toScreen(0.1, 0.1, 0.5, 0.2))
    }

    @Test
    fun `게임 영역으로 자른 프레임은 잘린 만큼 되돌린다`() {
        val v = CaptureView(1440, 3200, 720, 1600, GameArea.Rect(20, 100, 680, 1400))
        assertEquals(Box(40, 200, 1360, 2800), v.toScreen(0.0, 0.0, 1.0, 1.0))
        assertEquals(Box(720, 1600, 680, 1400), v.toScreen(0.5, 0.5, 0.5, 0.5))
    }

    @Test
    fun `화면 밖은 자르고 겹치지 않으면 null`() {
        val v = CaptureView(100, 100, 100, 100, null)
        assertEquals(Box(90, 0, 10, 100), v.toScreen(0.9, -0.5, 0.5, 2.0))
        assertNull(v.toScreen(1.1, 0.0, 0.5, 0.5))
    }
}
