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

    private fun place(b: Box = bubble, avoid: List<Box> = emptyList(), w: Int = 300, h: Int = 80, now: Side? = null, soft: List<Box> = emptyList()) =
        LinePlace.of(b, w, h, avoid, 1080, 2340, i, 16, now, soft)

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

    private val beside = Box(604, 740, 300, 80) // 화면 안쪽 옆

    @Test
    fun `되도록 피할 자리를 덜 덮는 쪽에 두고, 덮어도 접지 않는다`() {
        val p = place(soft = listOf(beside))
        assertEquals(Side.BELOW to false, p.side to p.covers)
        val all = place(soft = listOf(Box(0, 0, 1080, 2340)))
        assertEquals(Side.LEFT to false, all.side to all.covers)
    }

    @Test
    fun `되도록 피할 자리 때문에 읽는 자리를 덮지는 않는다`() {
        // 아래와 위가 모두 읽는 자리다
        val p = place(avoid = listOf(Box(0, 864, 1080, 300), Box(0, 500, 1080, 190)), soft = listOf(beside))
        assertEquals(Side.LEFT to false, p.side to p.covers)
    }

    @Test
    fun `되도록 피할 자리의 차이가 작으면 지금 쪽을 지킨다`() {
        val sliver = Box(604, 740, 300, 8)
        assertEquals(Side.LEFT, place(now = Side.LEFT, soft = listOf(sliver)).side)
        assertEquals(Side.BELOW, place(now = Side.LEFT, soft = listOf(beside)).side)
        assertEquals(Side.BELOW, place(soft = listOf(sliver)).side)
    }

    /** APK 152에서 찍은 육성 메인(fixtures tablet_main152_race_gain.jpg, 1904×3040) */
    @Test
    fun `육성 메인에서 단추와 이름을 함께 받으면 휴식 단추 위를 떠난다`() {
        val b = Box(10, 2238, 134, 137)
        val stats = listOf(Box(155, 1960, 1595, 195))
        val button = Box(168, 2224, 420, 262)
        val name = Box(320, 2380, 126, 80)
        fun side(w: Int, soft: List<Box>) = LinePlace.of(b, w, 78, stats, 1904, 3040, Insets(top = 60), 12, Side.RIGHT, soft).side
        assertEquals(Side.RIGHT, side(223, emptyList()))
        // 이름만 받으면 그림을 덮은 지금 자리도 괜찮다
        assertEquals(Side.RIGHT, side(223, listOf(name)))
        assertEquals(Side.BELOW, side(223, listOf(button, name)))
        // 긴 글은 아래에서 이름을 덮으므로 옆에 남는다
        assertEquals(Side.RIGHT, side(560, listOf(button, name)))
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

    private val menu = "추천: 섬 특훈"
    private fun folded() = LineText().apply {
        offer(menu)
        fold()
    }

    @Test
    fun `접힌 뒤 읽는 자리를 덮지 않게 되면 같은 글자라도 돌아온다`() {
        val t = folded()
        assertFalse(t.recheck(free = true, now = 1_000))
        t.offer(menu) // 피할 자리만 바뀌어 다시 왔다
        assertTrue(t.recheck(free = true, now = 1_000 + LineText.BACK_MS))
        assertEquals(menu, t.shown)
    }

    @Test
    fun `여전히 덮거나 잠깐만 비면 접힌 채 둔다`() {
        val t = folded()
        for (now in 0L..10_000L step 500) {
            // 비었다 덮었다를 되풀이한다
            assertFalse(t.recheck(free = now % 1_000 == 0L, now = now))
        }
        assertNull(t.shown)
        // 빈 것은 마지막으로 덮은 뒤부터 센다
        assertFalse(t.recheck(free = false, now = 20_000))
        assertFalse(t.recheck(free = true, now = 21_000))
        assertFalse(t.recheck(free = true, now = 21_000 + LineText.BACK_MS - 1))
        assertTrue(t.recheck(free = true, now = 21_000 + LineText.BACK_MS))
    }

    @Test
    fun `접지 않은 글자는 자리와 상관없이 보인다`() {
        val t = LineText()
        t.offer(menu)
        assertTrue(t.recheck(free = false, now = 0))
        assertEquals(menu, t.shown)
    }

    @Test
    fun `큰 상자는 읽는 자리와 되도록 피할 자리를 모두 비켜야 둔다`() {
        val b = Box(100, 100, 400, 100)
        assertTrue(LinePlace.roomy(b, emptyList(), emptyList(), shown = false))
        assertFalse(LinePlace.roomy(b, listOf(Box(490, 190, 50, 50)), emptyList(), shown = true))
        val edge = listOf(Box(100, 190, 400, 50)) // 1/10을 덮는다
        assertFalse(LinePlace.roomy(b, emptyList(), edge, shown = false))
        assertTrue(LinePlace.roomy(b, emptyList(), edge, shown = true))
        assertFalse(LinePlace.roomy(b, emptyList(), listOf(Box(100, 150, 400, 50)), shown = true))
    }

    @Test
    fun `까닭은 자리가 없으면 바로 빼고, 자리가 이어진 뒤에 되돌린다`() {
        val d = LineDetail()
        assertTrue(d.recheck(true, 0)) // 새 글자는 기다리지 않는다
        assertFalse(d.recheck(false, 100))
        assertFalse(d.recheck(true, 200))
        assertTrue(d.waiting)
        assertFalse(d.recheck(true, 200 + LineText.BACK_MS - 1))
        assertTrue(d.recheck(true, 200 + LineText.BACK_MS))
        assertFalse(d.waiting)
    }

    @Test
    fun `자리가 비었다 막혔다 하면 까닭을 뺀 채 둔다`() {
        val d = LineDetail()
        d.recheck(false, 0)
        for (now in 0L..10_000L step 500) assertFalse(d.recheck(now % 1_000 == 0L, now))
    }

    @Test
    fun `읽는 자리를 모르면 지금 모양을 지키고, 처음이면 까닭을 보이지 않는다`() {
        val d = LineDetail()
        assertFalse(d.recheck(null, 0))
        assertFalse(d.waiting)
        assertTrue(d.recheck(true, 10))
        assertTrue(d.recheck(null, 20))
        d.recheck(false, 30)
        d.recheck(true, 40)
        assertFalse(d.recheck(null, 50))
        assertFalse(d.recheck(true, 40 + LineText.BACK_MS)) // 모르던 동안은 세지 않는다
        d.reset()
        assertTrue(d.recheck(true, 5_000))
    }

    @Test
    fun `한글 낱말은 가운데서 줄이 바뀌지 않는다`() {
        assertEquals("체\u2060력 40, 실\u2060패", keepWords("체력 40, 실패"))
    }

    private fun slide(b: Box, avoid: List<Box>, soft: List<Box> = emptyList(), held: Box? = null) =
        LinePlace.slid(b, 500, 150, avoid, soft, 1080, 2340, i, 16, held)

    @Test
    fun `버블 옆이 막히면 같은 가장자리를 따라 가장 가까운 빈자리로 민다`() {
        val b = Box(0, 1600, 160, 160)
        val near = Box(0, 1400, 1080, 700)
        // 위쪽 빈자리가 더 가깝다
        val p = slide(b, listOf(near))!!
        assertEquals(Side.ABOVE to Box(0, 1250, 500, 150), p.side to p.box)
        // 오른쪽 가장자리의 버블이면 오른쪽 끝에 맞춘다
        assertEquals(580, slide(Box(920, 1600, 160, 160), listOf(near))!!.box.x)
        // 되도록 피할 자리도 비킨다
        val blocked = listOf(Box(0, 1200, 300, 200))
        assertEquals(Side.BELOW to 2100, slide(b, listOf(near), blocked)!!.let { it.side to it.box.y })
        assertEquals(1050, slide(b, listOf(Box(0, 1400, 1080, 880)), blocked)!!.box.y)
    }

    @Test
    fun `화면 높이의 4분의 1보다 멀면 밀지 않는다`() {
        val b = Box(0, 1600, 160, 160)
        assertEquals(1015, 1600 - 2340 / 4)
        assertEquals(865, slide(b, listOf(Box(0, 1015, 1080, 1265)))!!.box.y)
        assertNull(slide(b, listOf(Box(0, 1014, 1080, 1266))))
    }

    @Test
    fun `밀어 둔 자리가 아직 괜찮으면 지키고, 막히거나 멀어지면 다시 찾는다`() {
        val near = listOf(Box(0, 1400, 1080, 700))
        val held = Box(0, 1200, 500, 150)
        assertEquals(1200, slide(Box(0, 1600, 160, 160), near, held = held)!!.box.y)
        assertEquals(2100, slide(Box(0, 1600, 160, 160), near + Box(0, 1200, 1080, 200), held = held)!!.box.y)
        assertEquals(Side.BELOW, slide(Box(0, 1950, 160, 160), near, held = held)!!.side)
    }

    /** APK 152 점검의 버블 자리(화면 왼쪽, 높이 약 76%). 자리는 인식기가 낸 값이다(태블릿 1904×3040) */
    @Test
    fun `점검 때의 버블 자리에서도 메인과 훈련 메뉴에 까닭이 들어간다`() {
        val b = Box(10, 2238, 134, 137)
        for ((name, areas) in SPOTS) {
            val p = LinePlace.slid(b, 537, 145, areas, emptyList(), 1904, 3040, Insets(top = 60), 12)
            assertTrue(name, p != null && !p.covers && areas.none { it.overlaps(p.box) })
            assertTrue(name, b.y - (p!!.box.y + p.box.h) <= 760)
        }
    }
}

/** 저장소 캡처에서 인식기가 낸 피할 자리(avoid와 soft) */
private val SPOTS = mapOf(
    "main152_race_gain" to
        listOf(
            Box(492, 95, 436, 56),
            Box(648, 172, 889, 148),
            Box(185, 161, 235, 119),
            Box(1457, 342, 180, 77),
            Box(637, 344, 669, 71),
            Box(267, 2015, 164, 69),
            Box(547, 2015, 145, 69),
            Box(807, 2015, 153, 69),
            Box(1079, 2015, 153, 69),
            Box(1349, 2015, 145, 69),
            Box(1523, 2042, 214, 90),
            Box(143, 106, 50, 34),
            Box(1565, 1970, 103, 37),
            Box(68, 1677, 239, 50),
            Box(1314, 2609, 140, 62),
            Box(586, 2572, 140, 62),
            Box(172, 2228, 417, 257),
            Box(628, 2228, 649, 257),
            Box(1316, 2228, 417, 257),
            Box(310, 2373, 143, 89),
            Box(704, 2373, 504, 89),
            Box(1456, 2373, 142, 89),
            Box(184, 2553, 364, 262),
            Box(573, 2553, 365, 262),
            Box(966, 2553, 365, 262),
            Box(1357, 2553, 364, 262),
            Box(262, 2703, 207, 87),
            Box(686, 2703, 143, 87),
            Box(1015, 2703, 268, 87),
            Box(1435, 2703, 208, 87),
        ),
    "menu148_17_guts" to
        listOf(
            Box(492, 95, 436, 56),
            Box(648, 172, 889, 148),
            Box(185, 161, 235, 119),
            Box(1457, 342, 180, 77),
            Box(637, 344, 669, 71),
            Box(267, 2015, 164, 69),
            Box(547, 2015, 145, 69),
            Box(807, 2015, 153, 69),
            Box(1079, 2015, 153, 69),
            Box(1349, 2015, 145, 69),
            Box(1523, 2042, 214, 90),
            Box(143, 106, 50, 34),
            Box(1565, 1970, 103, 37),
            Box(120, 2860, 171, 133),
            Box(118, 2216, 1387, 534),
            Box(1584, 433, 273, 1365),
            Box(98, 1772, 1639, 243),
            Box(51, 720, 222, 33),
            Box(68, 1577, 512, 150),
            Box(170, 365, 137, 58),
            Box(1516, 2313, 256, 368),
        ),
)
