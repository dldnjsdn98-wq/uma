package kr.gongbang.uma.overlay

import org.junit.Assert.assertEquals
import org.junit.Test

class FrameHoldTest {
    private val hold = FrameHold()

    @Test
    fun `끄는 동안과 놓은 뒤 잠깐 멈춘다`() {
        assertEquals(0L, hold.until)
        hold.dragStarted()
        assertEquals(Long.MAX_VALUE, hold.until)
        hold.dragEnded(1000)
        assertEquals(1000 + FrameHold.SETTLE_MS, hold.until)
    }

    @Test
    fun `색이 바뀐 뒤 잠깐 멈추고, 끄는 중에 바뀌어도 끌기가 끝날 때까지 이어진다`() {
        hold.changed(1000)
        assertEquals(1000 + FrameHold.SETTLE_MS, hold.until)
        hold.dragStarted()
        hold.changed(2000)
        assertEquals(Long.MAX_VALUE, hold.until)
        hold.dragEnded(5000)
        assertEquals(5000 + FrameHold.SETTLE_MS, hold.until)
    }
}
