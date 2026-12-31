package kr.gongbang.uma.capture

import org.junit.Assert.assertEquals
import org.junit.Test

class CapturedVoteTest {
    private val vote = CapturedVote()

    @Test
    fun `찍힘은 언제든 바로 믿고, 찍히지 않음은 이어질 때만 믿는다`() {
        assertEquals(null, vote.offer(null))
        // 막 펼친 패널이 아직 없는 그림 한두 장으로는 정하지 않는다
        assertEquals(null, vote.offer(false))
        assertEquals(null, vote.offer(false))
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
