package kr.gongbang.uma.capture

import org.junit.Assert.assertEquals
import org.junit.Test

class CapturedVoteTest {
    private val vote = CapturedVote()

    @Test
    fun `첫 판정은 바로 쓰고, 찍힘은 언제든 바로 믿는다`() {
        assertEquals(null, vote.offer(null))
        assertEquals(false, vote.offer(false))
        assertEquals(true, vote.offer(true))
    }

    @Test
    fun `찍힌 것으로 본 뒤에는 한두 장이 어긋나도 그대로 둔다(D219)`() {
        vote.offer(true)
        assertEquals(true, vote.offer(false))
        assertEquals(true, vote.offer(false))
        assertEquals(true, vote.offer(true))
        assertEquals(true, vote.offer(false))
        assertEquals(true, vote.offer(null))
        assertEquals(true, vote.offer(false))
        assertEquals(false, vote.offer(false))
    }
}
