package kr.gongbang.uma.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RotationFitTest {
    private val screen = 1904 to 3040
    private val from = 1148 to 720
    private val white = 0xffffffff.toInt()
    private val black = 0xff000000.toInt()

    /** 1/4로 줄인 프레임에서 lit 안만 밝은 그림 */
    private fun picture(w: Int, h: Int, lit: GameArea.Rect) =
        IntArray(w * h) { i ->
            val x = i % w
            val y = i / w
            if (x in lit.x until lit.x + lit.w && y in lit.y until lit.y + lit.h) white else black
        }

    @Test
    fun `실기기에서 본 어긋난 자리를 찾는다(APK 120, 348,0 372x720)`() {
        val r = RotationFit.staleRect(screen, from, 720, 1148)!!
        assertEquals(348.0, r.x.toDouble(), 1.0)
        assertEquals(0, r.y)
        assertEquals(372.0, r.w.toDouble(), 1.0)
        assertEquals(720, r.h)
        // 세로에서 가로로 돌 때도 같은 식이다
        val l = RotationFit.staleRect(3040 to 1904, 720 to 1148, 1148, 720)!!
        assertEquals(0, l.x)
        assertTrue(l.y > 300)
    }

    @Test
    fun `어긋난 그림만 알아보고 정상 화면과 가운데 띠, 검은 화면은 넘어간다`() {
        val w = 180
        val h = 287
        val r = RotationFit.staleRect(screen, 287 to 180, w, h)!!
        fun stale(lit: GameArea.Rect) = RotationFit.isStale(picture(w, h, lit), w, h, r)
        assertTrue(stale(GameArea.Rect(87, 0, 93, 180)))
        assertFalse(stale(GameArea.Rect(0, 0, w, h)))
        assertFalse(stale(GameArea.Rect(34, 0, 112, h))) // 좌우 띠
        assertFalse(stale(GameArea.Rect(0, 90, w, 107))) // 위아래 띠
        assertFalse(stale(GameArea.Rect(0, 0, 0, 0)))
    }

    @Test
    fun `크기만 조금 바뀌어 가운데에 오면 판단하지 않는다`() {
        assertNull(RotationFit.staleRect(1080 to 2400, 720 to 1600, 720 to 1600))
        assertNotNull(RotationFit.staleRect(screen, from, 720, 1148))
    }

    @Test
    fun `세 번까지만 다시 맞추고, 그대로면 그만둔다`() {
        val fit = RotationFit()
        fit.resized(0, from)
        assertEquals(0, fit.nextTry())
        for (n in 1..RotationFit.MAX_TRIES) {
            assertTrue(fit.seen(true))
            assertEquals(n, fit.nextTry())
        }
        assertEquals(0, fit.nextTry())
        assertNull(fit.watching(100))
    }

    @Test
    fun `회전 뒤 잠시만 살펴보고, 어긋난 동안은 계속 본다`() {
        val fit = RotationFit()
        assertNull(fit.watching(0))
        fit.resized(1000, from)
        assertEquals(from, fit.watching(2000))
        assertNull(fit.watching(1000 + RotationFit.WATCH_MS))
        fit.seen(true)
        assertEquals(from, fit.watching(1000 + RotationFit.WATCH_MS))
        fit.seen(false)
        assertNull(fit.watching(1000 + RotationFit.WATCH_MS))
    }

    private fun RotationFit.Companion.staleRect(s: Pair<Int, Int>, f: Pair<Int, Int>, size: Pair<Int, Int>) =
        staleRect(s, f, size.first, size.second)
}
