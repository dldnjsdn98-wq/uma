package kr.gongbang.uma.overlay

import kr.gongbang.uma.overlay.OverlayGeometry.Box
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayGeometryTest {
    @Test
    fun `화면 밖으로 나간 상자를 안으로 맞춘다`() {
        assertEquals(Box(940, 0, 140, 140), OverlayGeometry.clamp(Box(2000, -50, 140, 140), 1080, 2340))
        assertEquals(Box(0, 10, 1080, 300), OverlayGeometry.clamp(Box(10, 10, 5000, 300), 1080, 2340))
    }

    @Test
    fun `비율로 기억한 위치는 회전 뒤에도 같은 쪽에 놓인다`() {
        val portrait = OverlayGeometry.fromFraction(1f, 0.3f, 140, 140, 1080, 2340)
        assertEquals(940, portrait.x)
        val (fx, fy) = OverlayGeometry.toFraction(portrait, 1080, 2340)
        val landscape = OverlayGeometry.fromFraction(fx, fy, 140, 140, 2340, 1080)
        assertEquals(2200, landscape.x) // 여전히 오른쪽 끝
        assertEquals(282, landscape.y)
    }

    @Test
    fun `버블을 놓으면 가까운 가장자리에 붙는다`() {
        assertEquals(0, OverlayGeometry.snapToEdge(Box(300, 500, 140, 140), 1080, 2340).x)
        assertEquals(940, OverlayGeometry.snapToEdge(Box(700, 500, 140, 140), 1080, 2340).x)
    }

    @Test
    fun `패널 크기는 비율 범위와 최소 크기를 지킨다`() {
        assertEquals(929 to 983, OverlayGeometry.panelSize(0.86f, 0.42f, 1080, 2340, 400, 300))
        assertEquals(400 to 300, OverlayGeometry.panelSize(0.1f, 0.1f, 1080, 2340, 400, 300))
    }

    @Test
    fun `안전 영역 밖(상단바·노치·내비게이션 바)으로 나가지 않는다`() {
        val i = OverlayGeometry.Insets(top = 120, bottom = 60)
        assertEquals(Box(0, 120, 300, 300), OverlayGeometry.inset(Box(0, 0, 300, 300), 1080, 2520, i))
        assertEquals(Box(10, 2160, 300, 300), OverlayGeometry.inset(Box(10, 2400, 300, 300), 1080, 2520, i))
        // 안전 영역보다 크면 줄인다
        assertEquals(Box(0, 120, 1080, 2340), OverlayGeometry.inset(Box(0, 0, 1080, 2520), 1080, 2520, i))
        // 가로: 왼쪽 노치
        assertEquals(90, OverlayGeometry.inset(Box(0, 0, 140, 140), 2520, 1080, OverlayGeometry.Insets(left = 90)).x)
    }

    @Test
    fun `크기 손잡이 - 왼쪽 위는 그대로, 끈 만큼 늘리고 줄이며 최소 크기와 화면 끝을 지킨다`() {
        val start = Box(100, 300, 600, 800)
        assertEquals(Box(100, 300, 750, 900), OverlayGeometry.resized(start, 150, 100, 400, 300, 1080, 2520))
        assertEquals(Box(100, 300, 400, 350), OverlayGeometry.resized(start, -500, -700, 400, 350, 1080, 2520))
        // 화면 오른쪽·아래를 넘으면 자른다(옮기지 않음)
        assertEquals(Box(100, 300, 980, 2220), OverlayGeometry.resized(start, 900, 3000, 400, 300, 1080, 2520))
        assertTrue(OverlayGeometry.HANDLE_TOUCH_DP >= 48)
    }

    @Test
    fun `탭과 끌기를 가른다`() {
        assertTrue(OverlayGeometry.isTap(3f, 4f, 8f))
        assertFalse(OverlayGeometry.isTap(10f, 0f, 8f))
    }

    @Test
    fun `막대 두께 - 세로면 위아래, 가로면 위와 오른쪽, 노치가 더 두꺼우면 노치`() {
        val notch = OverlayGeometry.Insets(top = 100)
        assertEquals(OverlayGeometry.Insets(0, 100, 0, 126), OverlayGeometry.barInsets(true, 63, 126, notch))
        assertEquals(OverlayGeometry.Insets(90, 63, 126, 0), OverlayGeometry.barInsets(false, 63, 126, OverlayGeometry.Insets(left = 90)))
    }

    /** 화면 폭, 높이, 안전 영역, dp 배율 */
    private class Case(val w: Int, val h: Int, val i: OverlayGeometry.Insets, val k: Float) {
        fun dp(v: Int) = (v * k).toInt()

        val target = OverlayGeometry.closeTarget(w, h, i, dp(80), dp(16))
        val bubble = dp(60)

        /** 화면 아래로 끝까지 끈 버블(안전 영역 안) */
        fun bottomAt(centerX: Int) = OverlayGeometry.inset(Box(centerX - bubble / 2, h, bubble, bubble), w, h, i)
        fun over(b: Box, was: Boolean = false) = OverlayGeometry.overCloseTarget(b, target, dp(56), was)
    }

    private val cases = listOf(
        Case(1080, 2400, OverlayGeometry.Insets(top = 100, bottom = 126), 2.625f), // 폰 세로
        Case(2400, 1080, OverlayGeometry.Insets(left = 100, right = 126), 2.625f), // 폰 가로(왼쪽 노치, 오른쪽 막대)
        Case(1812, 2176, OverlayGeometry.Insets(top = 90, bottom = 60), 2.625f), // 폴드 펼침
        Case(904, 2316, OverlayGeometry.Insets(top = 90, bottom = 126), 2.625f), // 폴드 접음
        Case(3040, 1904, OverlayGeometry.Insets(top = 60, bottom = 60), 2.5f), // 태블릿 가로
    )

    @Test
    fun `닫기 자리는 안전 영역 아래 가운데에 있다`() {
        for (c in cases) {
            val t = c.target
            assertEquals(t, OverlayGeometry.inset(t, c.w, c.h, c.i))
            assertEquals((c.i.left + c.w - c.i.right) / 2f, t.x + t.w / 2f, 1f)
            assertEquals(c.h - c.i.bottom - c.dp(16), t.y + t.h)
        }
    }

    @Test
    fun `가운데 자리 근처에 놓을 때만 닫히고, 아래 가장자리의 다른 곳은 닫히지 않는다`() {
        for (c in cases) {
            val center = c.target.x + c.target.w / 2
            assertTrue(c.over(Box(center - c.bubble / 2, c.target.y + c.dp(10), c.bubble, c.bubble)))
            assertTrue(c.over(c.bottomAt(center))) // 화면 끝까지 내려도 닫힌다
            assertFalse(c.over(c.bottomAt(0)))
            assertFalse(c.over(c.bottomAt(c.w)))
            assertFalse(c.over(c.bottomAt(c.w / 4)))
            assertFalse(c.over(Box(center - c.bubble / 2, c.h / 2, c.bubble, c.bubble)))
        }
    }

    @Test
    fun `닫기 자리 경계에서 강조가 깜빡이지 않는다`() {
        val target = Box(0, 0, 100, 100)
        fun at(d: Int) = Box(d, 0, 100, 100)
        assertFalse(OverlayGeometry.overCloseTarget(at(110), target, 100, was = false))
        assertTrue(OverlayGeometry.overCloseTarget(at(110), target, 100, was = true))
        assertFalse(OverlayGeometry.overCloseTarget(at(125), target, 100, was = true))
    }

    private fun beside(b: Box, panel: Box, w: Int = 1080, h: Int = 2280, i: OverlayGeometry.Insets = OverlayGeometry.Insets(top = 83, bottom = 132)) =
        OverlayGeometry.besidePanel(b, panel, w, h, i, 22, 176)

    @Test
    fun `펼친 패널과 겹친 버블은 같은 가장자리의 가까운 빈 곳으로 비킨다(D195)`() {
        val panel = Box(75, 83, 929, 775) // 1080×2280 기본 크기
        val bubble = Box(915, 635, 165, 165) // 기본 자리
        assertEquals(Box(915, 880, 165, 165), beside(bubble, panel))
        // 아래에 붙은 패널이면 위로
        assertEquals(Box(915, 1351 - 22 - 165, 165, 165), beside(Box(915, 1500, 165, 165), Box(75, 1351, 929, 797)))
        // 겹치지 않으면 그대로
        assertEquals(Box(915, 1200, 165, 165), beside(Box(915, 1200, 165, 165), panel))
    }

    @Test
    fun `위아래에 빈 곳이 없으면 반대쪽 가장자리로 간다`() {
        val i = OverlayGeometry.Insets(top = 60, right = 130)
        val panel = Box(1000, 60, 1270, 1020) // 가로 화면 오른쪽을 위아래로 채움
        assertEquals(Box(0, 400, 165, 165), beside(Box(2105, 400, 165, 165), panel, 2400, 1080, i))
    }

    @Test
    fun `패널이 화면을 채우면 위에 겹쳐 두되 위아래 단추 줄은 비운다`() {
        val panel = Box(0, 83, 1080, 2065)
        assertEquals(Box(915, 900, 165, 165), beside(Box(915, 900, 165, 165), panel))
        assertEquals(83 + 176, beside(Box(915, 83, 165, 165), panel).y)
        assertEquals(2148 - 176 - 165, beside(Box(915, 1983, 165, 165), panel).y)
    }

    @Test
    fun `우리 앱 위에서는 같은 높이의 같은 가장자리에 작게 비킨다`() {
        val i = OverlayGeometry.Insets(top = 90, bottom = 60)
        assertEquals(Box(1012, 757, 68, 132), OverlayGeometry.tucked(Box(915, 741, 165, 165), 68, 132, 1080, 2280, i))
        assertEquals(Box(0, 757, 68, 132), OverlayGeometry.tucked(Box(0, 741, 165, 165), 68, 132, 1080, 2280, i))
        // 막대나 노치를 덮지 않는다
        assertEquals(Box(972, 90, 68, 132), OverlayGeometry.tucked(Box(875, 40, 165, 165), 68, 132, 1080, 2280, i.copy(right = 40)))
    }
}
