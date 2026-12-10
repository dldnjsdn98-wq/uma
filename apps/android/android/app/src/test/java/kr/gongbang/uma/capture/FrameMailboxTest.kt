package kr.gongbang.uma.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FrameMailboxTest {
    @Test
    fun `새 프레임이 있으면 바로, 없으면 올라올 때 넘긴다`() {
        val m = FrameMailbox()
        m.reset()
        val got = mutableListOf<Int?>()
        m.await(0) { got.add(it?.seq) }
        assertEquals(1, m.waiting)
        m.publish(10, 720, 1560, "image/jpeg", "AAA")
        assertEquals(listOf<Int?>(1), got)
        m.await(0) { got.add(it?.seq) } // 이미 있는 1번
        m.await(1) { got.add(it?.seq) } // 기다림
        assertEquals(listOf<Int?>(1, 1), got)
        m.publish(20, 720, 1560, "image/jpeg", "BBB")
        assertEquals(listOf<Int?>(1, 1, 2), got)
    }

    @Test
    fun `시간 초과·세션 종료는 빈 값, 이미 끝난 요청은 다시 부르지 않는다`() {
        val m = FrameMailbox()
        val got = mutableListOf<Any?>()
        val w = m.await(0) { got.add(it) }
        m.timeout(w)
        m.timeout(w)
        assertEquals(listOf<Any?>(null), got)
        m.await(0) { got.add(it) }
        m.end()
        assertEquals(2, got.size)
        assertNull(got[1])
        assertEquals(0, m.waiting)
    }

    @Test
    fun `밀린 프레임은 덮어쓰고, republish는 새 순번을 매기며, reset은 1부터 다시 센다`() {
        val m = FrameMailbox()
        m.publish(0, 1, 1, "image/png", "a")
        m.publish(1, 1, 1, "image/png", "b")
        var f: FrameMailbox.Frame? = null
        m.await(0) { f = it }
        assertEquals(2, f!!.seq)
        assertEquals("b", f!!.data)
        val again = m.republish(5)!!
        assertEquals(3, again.seq)
        assertEquals(5L, again.at)
        assertEquals("b", again.data)
        m.reset()
        assertNull(m.republish(6))
        assertEquals(1, m.publish(7, 1, 1, "image/png", "c").seq)
    }
}
