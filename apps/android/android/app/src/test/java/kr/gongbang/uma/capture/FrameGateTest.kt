package kr.gongbang.uma.capture

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FrameGateTest {
    private fun solid(v: Int, n: Int = 16 * 16) = IntArray(n) { (0xff shl 24) or (v shl 16) or (v shl 8) or v }

    @Test
    fun `초당 fps장을 넘는 프레임은 보지 않는다`() {
        val g = FrameGate(fps = 2.0, threshold = 1.5, keepAliveMs = 2000)
        assertFalse(g.tooSoon(0))
        assertTrue(g.offer(0, FrameGate.signature(solid(10), 16, 16)))
        assertTrue(g.tooSoon(100))
        assertTrue(g.tooSoon(499))
        assertFalse(g.tooSoon(500))
    }

    @Test
    fun `변화가 없으면 건너뛰고 keepAlive마다 한 장은 보낸다`() {
        val g = FrameGate(fps = 3.0, threshold = 1.5, keepAliveMs = 2000)
        val a = FrameGate.signature(solid(10), 16, 16)
        val b = FrameGate.signature(solid(200), 16, 16)
        assertTrue(g.offer(0, a))
        assertFalse(g.offer(400, a))
        assertFalse(g.offer(1600, a))
        assertTrue(g.offer(2000, a)) // keepAlive
        assertTrue(g.offer(2400, b)) // 화면이 바뀜
        assertFalse(g.keepAliveDue(3000))
        assertTrue(g.keepAliveDue(4400))
        g.markSent(4400)
        assertFalse(g.keepAliveDue(4500))
    }

    @Test
    fun `서명은 칸 평균 밝기다`() {
        val sig = FrameGate.signature(solid(100, 32 * 32), 32, 32)
        assertEquals(256, sig.size)
        assertArrayEquals(IntArray(256) { 100 }, sig)
        assertEquals(0.0, FrameGate.distance(sig, sig), 0.0)
        assertEquals(255.0, FrameGate.distance(sig, IntArray(3)), 0.0)
    }

    @Test
    fun `검은 단색 프레임을 가려낸다`() {
        assertTrue(FrameGate.isBlack(IntArray(256)))
        assertTrue(FrameGate.isBlack(IntArray(256) { 3 }))
        assertFalse(FrameGate.isBlack(IntArray(256) { if (it % 2 == 0) 0 else 40 }))
        assertFalse(FrameGate.isBlack(IntArray(256) { 180 }))
    }

    @Test
    fun `캡처 크기는 짧은 변 기준으로 줄이고 짝수로 맞춘다`() {
        assertEquals(720 to 1560, FrameGate.scaledSize(1080, 2340, 720))
        assertEquals(1560 to 720, FrameGate.scaledSize(2340, 1080, 720)) // 가로
        assertEquals(640 to 1386, FrameGate.scaledSize(640, 1387, 720)) // 늘리지 않음
    }
}
