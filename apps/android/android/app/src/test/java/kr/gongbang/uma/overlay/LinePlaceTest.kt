package kr.gongbang.uma.overlay

import kr.gongbang.uma.overlay.LinePlace.Side
import kr.gongbang.uma.overlay.OverlayGeometry.Box
import kr.gongbang.uma.overlay.OverlayGeometry.Insets
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LinePlaceTest {
    private val i = Insets(top = 90, bottom = 60)
    private val bubble = Box(920, 700, 160, 160) // 오른쪽 가장자리

    private fun place(b: Box = bubble, avoid: List<Box> = emptyList(), w: Int = 300, h: Int = 80, now: Side? = null) =
        LinePlace.of(b, w, h, avoid, 1080, 2340, i, 16, now)

    @Test
    fun `버블의 화면 안쪽 옆에 둔다`() {
        assertEquals(Box(604, 740, 300, 80), place().box)
        assertEquals(Box(176, 740, 300, 80), place(Box(0, 700, 160, 160)).box)
    }

    @Test
    fun `읽는 자리를 피해 아래, 위로 옮기고 버블의 바깥쪽 끝에 맞춘다`() {
        val left = Box(500, 700, 420, 160)
        assertEquals(Side.BELOW to Box(780, 876, 300, 80), place(avoid = listOf(left)).let { it.side to it.box })
        val below = Box(0, 860, 1080, 300)
        val p = place(avoid = listOf(left, below))
        assertEquals(Side.ABOVE to Box(780, 604, 300, 80), p.side to p.box)
        assertFalse(p.covers)
    }

    @Test
    fun `어디에 두어도 덮으면 가장 덜 덮는 쪽에 두고 알린다`() {
        val p = place(avoid = listOf(Box(0, 640, 1080, 400), Box(1000, 604, 80, 80)))
        assertEquals(Side.ABOVE, p.side)
        assertTrue(p.covers)
    }

    @Test
    fun `지금 있는 쪽이 괜찮으면 뛰지 않고, 덮게 되면 옮긴다`() {
        assertEquals(Side.ABOVE, place(now = Side.ABOVE).side)
        assertEquals(Side.LEFT, place(now = Side.ABOVE, avoid = listOf(Box(700, 600, 300, 80))).side)
    }

    /** 폰, 접은 폴드, 펼친 폴드, 가로 화면 어디에 버블이 있어도 */
    @Test
    fun `안전 영역 안에 있고 버블과 겹치지 않는다`() {
        val screens = listOf(1080 to 2340, 904 to 2316, 1812 to 2176, 2340 to 1080)
        for ((w, h) in screens) for (x in listOf(0, w / 2 - 80, w - 160)) for (y in listOf(90, h / 2, h - 220)) {
            // 큰 글자의 긴 한 줄
            for ((lw, lh) in listOf(300 to 80, w - 32 to 150)) {
                val b = Box(x, y, 160, 160)
                val p = LinePlace.of(b, lw, lh, emptyList(), w, h, i, 16)
                assertEquals(p.box, OverlayGeometry.inset(p.box, w, h, i))
                assertEquals(lw to lh, p.box.w to p.box.h)
                assertFalse("$w×$h $x,$y", p.box.overlaps(b))
            }
        }
    }

    @Test
    fun `접은 글자는 다시 와도 접힌 채이고, 다른 글자나 지운 뒤에 온 것은 보인다`() {
        val t = LineText()
        t.offer("추천: 휴식")
        assertEquals("추천: 휴식", t.shown)
        t.fold()
        t.offer("추천: 휴식")
        assertNull(t.shown)
        t.offer("추천: 외출")
        assertEquals("추천: 외출", t.shown)
        t.fold()
        t.offer(null)
        t.offer("추천: 외출")
        assertEquals("추천: 외출", t.shown)
    }
}
