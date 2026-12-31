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

    @Test
    fun `펼친 패널과 조금이라도 겹치는 테두리만 뺀다(D482)`() {
        fun at(y: Int) = OutlineShape.of(Box(40, y, 1000, 200), 0, "목표", 6, 90, 42)
        val rows = listOf(at(500), at(800), at(1100))
        assertEquals(rows, OutlineShape.outside(rows, null))
        // 가운데 줄에만 걸친 패널
        assertEquals(listOf(rows[0], rows[2]), OutlineShape.outside(rows, Box(700, 850, 600, 100)))
        // 줄 바깥에 그린 선(6px)까지 본다. 닿기만 한 것은 겹친 것이 아니다
        assertEquals(listOf(rows[1], rows[2]), OutlineShape.outside(rows, Box(0, 705, 1080, 50)))
        assertEquals(rows, OutlineShape.outside(rows, Box(0, 706, 1080, 88)))
        assertEquals(emptyList<OutlineShape>(), OutlineShape.outside(rows, Box(0, 0, 1080, 2400)))
    }

    @Test
    fun `표시가 줄 밖에 있으면 그 자리도 본다`() {
        val s = OutlineShape.of(row, 0, "추천", 6, 90, 42, Box(100, 400, 200, 50))
        assertEquals(emptyList<OutlineShape>(), OutlineShape.outside(listOf(s), Box(0, 380, 300, 60)))
    }
}
