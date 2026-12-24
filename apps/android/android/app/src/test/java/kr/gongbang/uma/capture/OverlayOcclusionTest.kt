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

    private val panel = 0xFFFBFAF7.toInt()
    private fun gray(v: Int) = (0xff shl 24) or (v shl 16) or (v shl 8) or v
    private fun over(bg: Int, a: Float) = listOf(16, 8, 0).fold(0xff shl 24) { acc, s ->
        acc or (((panel shr s and 0xff) * a + (bg shr s and 0xff) * (1 - a)).toInt() shl s)
    }

    /** 게임 화면처럼 조금씩 다른 바탕 */
    private fun game(base: Int) = IntArray(60) { gray((base + it % 7 * 3).coerceAtMost(255)) }

    private fun judge(base: Int, alpha: Float, captured: Boolean, neighbours: Boolean = true): Boolean? {
        val above = game(base)
        val strip = IntArray(60 * 5) { val bg = above[(it + 3) % 60]; if (captured) over(bg, alpha) else bg }
        return OverlayOcclusion.captured(strip, 60, above.takeIf { neighbours }, null, panel, alpha)
    }

    @Test
    fun `옅은 패널도 찍혔는지 가린다 - 어두운 바탕과 중간 바탕`() {
        for (base in listOf(10, 60, 120)) for (alpha in listOf(1f, 0.8f, 0.55f, 0.8f * 0.6f, 0.3f)) {
            // 색 차가 너무 작으면 가릴 수 없다(다음 테스트)
            if (alpha * (247 - base - 18) < 40) continue
            assertEquals("찍힘, 바탕 $base alpha $alpha", true, judge(base, alpha, captured = true))
            assertEquals("안 찍힘, 바탕 $base alpha $alpha", false, judge(base, alpha, captured = false))
        }
    }

    @Test
    fun `바탕이 패널만큼 밝으면 옅은 패널은 가릴 수 없다고 하고, 진하면 전처럼 본다`() {
        for (alpha in listOf(0.8f, 0.55f)) for (captured in listOf(true, false)) assertEquals(null, judge(235, alpha, captured))
        assertEquals(true, judge(235, 0.94f, captured = true))
    }

    @Test
    fun `바깥 픽셀을 볼 수 없으면 판정을 미룬다`() {
        assertEquals(null, judge(60, 0.8f, captured = true, neighbours = false))
        assertEquals(true, judge(60, 0.94f, captured = true, neighbours = false))
    }

    @Test
    fun `위쪽을 볼 수 없으면 옆의 색으로 가린다`() {
        val side = IntArray(5) { gray(40 + it) }
        val strip = IntArray(60 * 5) { over(side[it / 60], 0.55f) }
        assertEquals(true, OverlayOcclusion.captured(strip, 60, null, side, panel, 0.55f))
        assertEquals(false, OverlayOcclusion.captured(IntArray(60 * 5) { side[it / 60] }, 60, null, side, panel, 0.55f))
    }

    @Test
    fun `재현 - 바탕색만 보던 전의 판정은 옅은 패널을 놓친다`() {
        assertEquals(false, OverlayOcclusion.matchesColor(IntArray(300) { over(gray(60), 0.8f) }, panel))
    }

    @Test
    fun probeIsSkippedOnlyWhenBubbleCoversTheStripOrItsEdges() {
        val panel = Box(100, 200, 800, 600)
        fun covered(b: Box?) = OverlayOcclusion.probeCovered(panel, 40, b)
        assertTrue(covered(Box(90, 180, 150, 150))) // 왼쪽 위 모서리를 덮음
        assertTrue(covered(Box(200, 40, 150, 155))) // 바로 위(뒤의 색을 읽는 줄)
        assertFalse(covered(Box(100, 240, 150, 150))) // 띠 아래
        assertFalse(covered(Box(750, 180, 150, 150))) // 오른쪽 위
        assertFalse(covered(Box(100, 30, 150, 150))) // 띄워서 비켜 둔 자리
        assertFalse(covered(null))
    }

    /** D219: 라이트 색으로 칠한 패널을 다크 색으로 보면 찍히지 않은 것이 된다. 그래서 칠해진 색(PanelWindow.paintedColor)을 쓴다 */
    @Test
    fun capturedNeedsTheColorThePanelIsPaintedWith() {
        val light = 0xfffbfaf7.toInt()
        val dark = 0xff1a1e1b.toInt()
        val strip = IntArray(40) { light }
        assertEquals(true, OverlayOcclusion.captured(strip, 20, null, null, light, 0.94f))
        assertEquals(false, OverlayOcclusion.captured(strip, 20, null, null, dark, 0.94f))
    }
}
