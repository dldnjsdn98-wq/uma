package kr.gongbang.uma.overlay

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TouchOpacityTest {
    @Test
    fun `창이 하나면 한도 그대로, 둘이 겹치면 합쳐도 한도를 넘지 않는다`() {
        assertEquals(0.8f, TouchOpacity.perWindow(0.8f, 1))
        for (limit in listOf(0.8f, 0.5f, 0f)) {
            val a = TouchOpacity.perWindow(limit, 2)
            assertTrue(1 - (1 - a) * (1 - a) <= limit + 1e-6f)
        }
        assertEquals(0.55f, TouchOpacity.perWindow(0.8f, 2))
    }
}
