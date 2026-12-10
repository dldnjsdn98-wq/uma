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
    fun `탭과 끌기를 가른다`() {
        assertTrue(OverlayGeometry.isTap(3f, 4f, 8f))
        assertFalse(OverlayGeometry.isTap(10f, 0f, 8f))
    }
}
