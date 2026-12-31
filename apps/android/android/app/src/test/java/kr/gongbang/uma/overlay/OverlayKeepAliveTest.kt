package kr.gongbang.uma.overlay

import kr.gongbang.uma.overlay.KeepAliveSwitch.Action
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayKeepAliveTest {
    @Test
    fun runsOnlyWhileBubbleIsShownWithoutCapture() {
        assertTrue(OverlayKeepAlive.shouldRun(bubbleShown = true, capturing = false))
        // 캡처 중에는 캡처 서비스가 지킨다(알림 둘 방지)
        assertFalse(OverlayKeepAlive.shouldRun(bubbleShown = true, capturing = true))
        assertFalse(OverlayKeepAlive.shouldRun(bubbleShown = false, capturing = false))
        assertFalse(OverlayKeepAlive.shouldRun(bubbleShown = false, capturing = true))
    }

    private val switch = KeepAliveSwitch()

    @Test
    fun `시작하는 중에는 밖에서 멈추지 않고, 뜬 뒤 스스로 멈춘다(D237)`() {
        assertEquals(Action.START, switch.want(true))
        assertEquals(Action.NONE, switch.want(false))
        assertFalse(switch.entered())
        // 멈춘 뒤 다시 켤 수 있다
        switch.destroyed()
        assertEquals(Action.START, switch.want(true))
        assertTrue(switch.entered())
        assertEquals(Action.STOP, switch.want(false))
    }

    @Test
    fun `빠르게 켜고 꺼도 시작은 한 번이고 마지막 상태를 따른다`() {
        assertEquals(Action.START, switch.want(true))
        repeat(5) {
            assertEquals(Action.NONE, switch.want(false))
            assertEquals(Action.NONE, switch.want(true))
        }
        assertTrue(switch.entered())
        assertEquals(Action.NONE, switch.want(true))
    }

    @Test
    fun `멈추자마자 다시 켜면 앞 서비스의 끝이 새 시작을 지우지 않는다`() {
        switch.want(true)
        switch.entered()
        assertEquals(Action.STOP, switch.want(false))
        assertEquals(Action.START, switch.want(true))
        switch.destroyed()
        assertEquals(Action.NONE, switch.want(false))
        assertFalse(switch.entered())
    }

    @Test
    fun `시작하지 못했거나 시스템이 없앴으면 다음에 다시 켠다`() {
        switch.want(true)
        switch.failed()
        assertEquals(Action.START, switch.want(true))
        switch.entered()
        switch.destroyed()
        assertEquals(Action.START, switch.want(true))
    }
}
