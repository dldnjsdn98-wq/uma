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

    /** T24: 테두리는 화면 px로 그린다. 줄인 프레임에서 본 줄이 어느 화면비에서도 제자리로 돌아온다 */
    @Test
    fun `화면비마다 줄 자리가 프레임 한 점 안으로 되돌아온다`() {
        val screens = listOf(1080 to 1920, 1080 to 2340, 1440 to 3200, 1080 to 2520, 904 to 2316, 1812 to 2176, 1904 to 3040)
        for ((w, h) in screens) {
            val (fw, fh) = FrameGate.scaledSize(w, h, 720)
            val kx = w.toDouble() / fw
            val ky = h.toDouble() / fh
            // 노치와 아래 막대를 뺀 게임 영역
            val crop = GameArea.Rect(0, fh / 25, fw, fh - fh / 25 - fh / 20)
            val row = Box(w * 5 / 100, h * 40 / 100, w * 90 / 100, h * 10 / 100)
            val got = CaptureView(w, h, fw, fh, crop).toScreen(
                (row.x / kx - crop.x) / crop.w,
                (row.y / ky - crop.y) / crop.h,
                row.w / kx / crop.w,
                row.h / ky / crop.h,
            )!!
            assertEquals("$w×$h x", row.x.toDouble(), got.x.toDouble(), kx)
            assertEquals("$w×$h y", row.y.toDouble(), got.y.toDouble(), ky)
            assertEquals("$w×$h w", row.w.toDouble(), got.w.toDouble(), kx)
            assertEquals("$w×$h h", row.h.toDouble(), got.h.toDouble(), ky)
        }
    }
}
