package kr.gongbang.uma

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RendererRecoveryTest {
    @Test
    fun `쓰던 중에 죽으면 다시 만들고, 뜨자마자 죽으면 되풀이하지 않는다`() {
        assertTrue(RendererRecovery.shouldRecreate(60_000))
        assertFalse(RendererRecovery.shouldRecreate(500))
    }
}
