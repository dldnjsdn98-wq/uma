package kr.gongbang.uma.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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
        // 잘라 낸 게임 영역도 다시 올릴 때 유지
        m.publish(8, 720, 1560, "image/jpeg", "d", GameArea.Rect(0, 40, 720, 1560), 720, 1680)
        val kept = m.republish(9)!!
        assertEquals(GameArea.Rect(0, 40, 720, 1560), kept.area)
        assertEquals(1680, kept.fullHeight)
        // 앱이 앞에 있었는지는 새 값을 주면 바꾸고, 안 주면 앞 프레임의 값이다
        assertFalse(kept.appInFront)
        assertTrue(m.republish(9, true)!!.appInFront)
        assertTrue(m.republish(9)!!.appInFront)
        assertFalse(m.republish(9, false)!!.appInFront)
        m.reset()
        assertNull(m.republish(6))
        assertEquals(1, m.publish(7, 1, 1, "image/png", "c").seq)
    }
}
