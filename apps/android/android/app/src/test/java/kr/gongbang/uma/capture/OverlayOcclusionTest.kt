package kr.gongbang.uma.capture

import kr.gongbang.uma.capture.OverlayOcclusion.Box
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayOcclusionTest {
    @Test
    fun mapsScreenBoxToSentFrameWithCropAndClip() {
        // 화면 1080×1720 → 캡처 720×1146(×2/3), 패널 (540, 30, 900, 600)
        val r = OverlayOcclusion.toFrame(Box(540, 30, 900, 600), 1080, 1720, 720, 1146, null, 720, 1146)
        assertEquals(GameArea.Rect(360, 19, 360, 401), r)
        // 위를 32 잘라 보냈으면 그만큼 옮기고, 프레임 밖은 자른다
        val c = OverlayOcclusion.toFrame(Box(0, 0, 300, 90), 1080, 1720, 720, 1146, GameArea.Rect(0, 32, 720, 1114), 720, 1114)
        assertEquals(GameArea.Rect(0, 0, 200, 28), c)
        // 잘린 바깥이면 없음
        assertNull(OverlayOcclusion.toFrame(Box(0, 0, 300, 40), 1080, 1720, 720, 1146, GameArea.Rect(0, 32, 720, 1114), 720, 1114))
    }

    @Test
    fun probeStripAvoidsGripAndStaysInTopMargin() {
        val s = OverlayOcclusion.probeStrip(Box(100, 200, 800, 600), 40, 1000, 2000, 500, 1000)!!
        // 화면 x 140~380, y 210~230 → 프레임(÷2)
        assertEquals(GameArea.Rect(70, 105, 120, 10), s)
    }

    @Test
    fun panelColorMatchDecidesWhetherOverlayIsCaptured() {
        val bg = 0xFFFBFAF7.toInt()
        // 패널이 찍힘(불투명도 0.94로 조금 섞임)
        val captured = IntArray(100) { if (it % 10 == 0) 0xFF102030.toInt() else 0xFFF0EEE8.toInt() }
        assertTrue(OverlayOcclusion.matchesColor(captured, bg))
        // 단일 앱 공유: 그 자리엔 게임 그림
        val game = IntArray(100) { 0xFF000000.toInt() or (it * 2731) }
        assertFalse(OverlayOcclusion.matchesColor(game, bg))
        assertFalse(OverlayOcclusion.matchesColor(IntArray(0), bg))
    }
}
