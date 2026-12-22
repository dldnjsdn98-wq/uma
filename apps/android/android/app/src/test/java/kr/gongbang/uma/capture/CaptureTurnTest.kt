package kr.gongbang.uma.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureTurnTest {
    private val turn = CaptureTurn()

    @Test
    fun `시작 전에 실패해도, 도는 중에 끝나도 끝은 한 번 알린다`() {
        val a = turn.begin()
        assertTrue(turn.end(a, "error"))
        assertFalse(turn.end(a, "stopped"))
        assertEquals("error", turn.lastEnd)
        val b = turn.begin()
        assertTrue(turn.started(b))
        assertTrue(turn.end(b, "ended"))
        assertFalse(turn.active)
    }

    @Test
    fun `앞 공유의 늦은 끝은 새 공유를 끝내지 않고, 새 공유의 끝은 그대로 알린다`() {
        val a = turn.begin()
        turn.started(a)
        val b = turn.begin()
        assertFalse(turn.end(a, "stopped"))
        assertTrue(turn.started(b))
        assertTrue(turn.running)
        assertTrue(turn.end(b, "ended"))
    }

    @Test
    fun `멈추는 중인 공유에는 새 시작 요청을 붙이지 않는다`() {
        val a = turn.begin()
        assertTrue(turn.joinable)
        turn.started(a)
        assertTrue(turn.joinable)
        turn.stopping()
        assertTrue(turn.active)
        assertFalse(turn.joinable)
        turn.begin()
        assertTrue(turn.joinable)
    }

    @Test
    fun `이미 끝난 차례는 시작되지 않는다`() {
        val a = turn.begin()
        turn.end(a, "error")
        assertFalse(turn.started(a))
        assertFalse(turn.running)
    }
}
