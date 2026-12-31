package kr.gongbang.uma.overlay

import kr.gongbang.uma.capture.OverlayOcclusion.Box
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class OutlineShapeTest {
    private val row = Box(40, 500, 1000, 200)

    @Test
    fun `선은 줄 바깥 네 변에 둔다`() {
        val s = OutlineShape.of(row, 0, "필수", 6, 90, 42)
        assertEquals(listOf(Box(34, 494, 1012, 6), Box(34, 700, 1012, 6), Box(34, 500, 6, 200), Box(1040, 500, 6, 200)), s.lines)
    }

    @Test
    fun `표시는 스킬 이름(왼쪽 62%) 밖, 가로 62~72%와 위쪽 1_4 안에 둔다`() {
        assertEquals(Box(660, 500, 90, 42), OutlineShape.of(row, 0, "필수", 6, 90, 42).tag)
        // 줄이 작거나 글자가 크면 자리 안으로 줄인다
        for (r in listOf(row, Box(0, 0, 300, 60))) {
            val t = OutlineShape.of(r, 0, "필수", 6, 400, 400).tag
            assertTrue(t.x >= r.x + r.w * 0.62 && t.x + t.w <= r.x + r.w * 0.72 + 1)
            assertTrue(t.y >= r.y && t.y + t.h <= r.y + r.h * 0.25)
        }
    }

    @Test
    fun `표시 자리를 받으면 그 가운데에 두고, 좁으면 그 안으로 줄인다(T26)`() {
        assertEquals(Box(155, 429, 90, 42), OutlineShape.of(row, 0, "추천", 6, 90, 42, Box(100, 400, 200, 100)).tag)
        assertEquals(Box(100, 400, 60, 20), OutlineShape.of(row, 0, "추천", 6, 90, 42, Box(100, 400, 60, 20)).tag)
    }
}
