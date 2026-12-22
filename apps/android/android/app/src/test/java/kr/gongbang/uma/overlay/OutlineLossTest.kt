package kr.gongbang.uma.overlay

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OutlineLossTest {
    private val l = OutlineLoss()

    @Test
    fun `지운 순간이 아니라 다시 그릴 수 있게 된 때 한 번만 알린다`() {
        l.requested(empty = false, drawn = true)
        assertFalse(l.ready(canDraw = true))
        l.lost(had = true)
        assertFalse(l.ready(canDraw = false))
        assertTrue(l.ready(canDraw = true))
        assertFalse(l.ready(canDraw = true))
    }

    @Test
    fun `그리지 못한 요청도 그릴 수 있게 되면 알린다`() {
        l.requested(empty = false, drawn = false)
        assertTrue(l.ready(canDraw = true))
    }

    @Test
    fun `테두리가 없었거나 앱이 지웠거나 인식이 끝났으면 알리지 않는다`() {
        l.lost(had = false)
        assertFalse(l.ready(canDraw = true))
        l.lost(had = true)
        l.requested(empty = true, drawn = true)
        assertFalse(l.ready(canDraw = true))
        l.lost(had = true)
        l.forget()
        assertFalse(l.ready(canDraw = true))
    }

    @Test
    fun `잃은 뒤 앱이 먼저 다시 그렸으면 알리지 않는다`() {
        l.lost(had = true)
        l.requested(empty = false, drawn = true)
        assertFalse(l.ready(canDraw = true))
    }
}
