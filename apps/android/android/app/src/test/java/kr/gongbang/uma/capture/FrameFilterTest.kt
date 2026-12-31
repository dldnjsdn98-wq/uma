package kr.gongbang.uma.capture

import kr.gongbang.uma.capture.FrameFilter.Idle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FrameFilterTest {
    private val gate = FrameGate(fps = 2.0, threshold = 1.5, keepAliveMs = 2000)
    private val filter = FrameFilter(gate, OverlayGuard(maxHoldMs = 6000))

    private fun sig(v: Int) = IntArray(FrameGate.SIG * FrameGate.SIG) { v }

    /** 위쪽 띠만 밝기가 top인 화면 */
    private fun grid(top: Int) = IntArray(OverlayGuard.COLS * OverlayGuard.ROWS) { if (it / OverlayGuard.COLS < OverlayGuard.BAND) top else 100 }

    /** FrameProcessor처럼 한 장을 본다. 보냈으면 true */
    private fun process(now: Long, top: Int) = filter.look(now, sig(top), sensitive = false) && filter.settle(now, grid(top))

    /** 화면이 멈춘 채 1초마다 확인한다. 보류한 그림을 보낸 시각(없으면 null) */
    private fun still(from: Long, to: Long, top: Int): Long? {
        for (now in from..to step 1000) {
            when (filter.idle(now, noView = false)) {
                Idle.NONE -> Unit
                Idle.REPEAT -> gate.markSent(now)
                Idle.LOOK_AGAIN -> if (process(now, top)) return now else gate.markSent(now)
            }
        }
        return null
    }

    @Test
    fun `위쪽만 바뀐 새 화면에서 멈춰도 보류 시간이 지나면 보낸다(D293)`() {
        assertTrue(process(0, 100))
        assertFalse(process(1000, 180))
        assertTrue(filter.holding)
        val sent = still(2000, 20_000, 180)
        assertTrue("sent=$sent", sent != null && sent in 7000L..9000L)
        assertFalse(filter.holding)
        // 보낸 뒤에는 평소처럼 같은 그림을 다시 올린다
        assertEquals(Idle.REPEAT, filter.idle(sent!! + 2000, noView = false))
    }

    @Test
    fun `보류 시간 안에는 겹친 그림을 보내지 않고, 알림이 사라지면 바로 보낸다`() {
        assertTrue(process(0, 100))
        assertFalse(process(1000, 180))
        assertEquals(null, still(2000, 6000, 180))
        assertTrue(process(6500, 100))
        assertFalse(filter.holding)
    }

    @Test
    fun `보류한 것이 없으면 마지막 그림을 다시 올린다`() {
        process(0, 100)
        assertEquals(Idle.NONE, filter.idle(1000, noView = false))
        assertEquals(Idle.REPEAT, filter.idle(2000, noView = false))
        assertEquals(Idle.LOOK_AGAIN, filter.idle(2000, noView = true))
    }
}
