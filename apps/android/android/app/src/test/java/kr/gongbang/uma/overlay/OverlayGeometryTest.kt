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
        assertEquals(929 to 983, OverlayGeometry.panelSize(0.86f, 0.42f, 1080, 2340, 400))
        assertEquals(400 to 468, OverlayGeometry.panelSize(0.1f, 0.1f, 1080, 2340, 400))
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
        assertEquals(Box(100, 300, 750, 900), OverlayGeometry.resized(start, 150, 100, 400, 1080, 2520))
        assertEquals(Box(100, 300, 400, 400), OverlayGeometry.resized(start, -500, -700, 400, 1080, 2520))
        // 화면 오른쪽·아래를 넘으면 자른다(옮기지 않음)
        assertEquals(Box(100, 300, 980, 2220), OverlayGeometry.resized(start, 900, 3000, 400, 1080, 2520))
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
}
