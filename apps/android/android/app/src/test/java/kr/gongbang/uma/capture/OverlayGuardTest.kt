package kr.gongbang.uma.capture

import kr.gongbang.uma.capture.OverlayGuard.Companion.BAND
import kr.gongbang.uma.capture.OverlayGuard.Companion.COLS
import kr.gongbang.uma.capture.OverlayGuard.Companion.ROWS
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayGuardTest {
    private fun screen(seed: Int) = IntArray(COLS * ROWS) { i -> (i * 37 + seed * 101) % 200 + 20 }

    /** 위쪽 rows줄을 흰 카드로 덮는다 */
    private fun withCard(s: IntArray, from: Int = 1, rows: Int = 5) =
        s.copyOf().also { for (r in from until from + rows) for (c in 1 until COLS - 1) it[r * COLS + c] = 245 }

    @Test
    fun `위쪽 띠만 바뀌면 알림으로 보고 사라질 때까지 기다린다`() {
        val g = OverlayGuard()
        val a = screen(1)
        assertTrue(g.offer(0, a))
        assertFalse(g.offer(500, withCard(a)))
        assertTrue(g.holding)
        assertFalse(g.offer(1000, withCard(a)))
        // 알림이 사라지면 원래 화면 그대로 → 보낸다
        assertTrue(g.offer(1500, a))
        assertFalse(g.holding)
    }

    @Test
    fun `아래까지 바뀌면 화면 전환이라 보낸다`() {
        val g = OverlayGuard()
        assertTrue(g.offer(0, screen(1)))
        assertTrue(g.offer(500, screen(2)))
        // 알림이 뜬 채로 화면이 바뀌어도 보낸다
        assertFalse(g.offer(1000, withCard(screen(2))))
        assertTrue(g.offer(1500, withCard(screen(3))))
    }

    @Test
    fun `오래 가면 받아들이고, 작은 변화(시계)는 알림으로 보지 않는다`() {
        val g = OverlayGuard(maxHoldMs = 3000)
        val a = screen(1)
        assertTrue(g.offer(0, a))
        assertFalse(g.offer(500, withCard(a)))
        assertFalse(g.offer(2000, withCard(a)))
        assertTrue(g.offer(3600, withCard(a)))
        // 위쪽 한 칸만 조금 바뀜(시계 숫자)
        val clock = withCard(a).copyOf().also { it[0] = (it[0] + 40) % 255 }
        assertTrue(g.offer(4000, clock))
        assertEquals(8, BAND)
    }

    @Test
    fun `밝기 격자`() {
        assertEquals(255, OverlayGuard.grid(intArrayOf(0xffffffff.toInt()))[0])
        assertEquals(0, OverlayGuard.grid(intArrayOf(0xff000000.toInt()))[0])
    }
}
