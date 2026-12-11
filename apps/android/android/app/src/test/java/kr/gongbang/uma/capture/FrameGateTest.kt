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
    fun `캡처 크기는 게임 영역 폭이 720이 되게, 긴 변은 1920까지, 짝수로 맞춘다`() {
        // 폰 세로: 게임 폭 = 화면 폭 → 짧은 변 720(예전과 같다)
        assertEquals(720 to 1560, FrameGate.scaledSize(1080, 2340, 720))
        assertEquals(720 to 1680, FrameGate.scaledSize(1080, 2520, 720))
        // 폴드 펼침(폭/높이 0.9): 게임 폭 = 높이 × 9/16 → 가운데 기둥이 720이 되게(예전 720×798이면 기둥 ≈ 449)
        assertEquals(1154 to 1280, FrameGate.scaledSize(1812, 2008, 720))
        // 가로 화면은 긴 변 1920에서 멈춘다
        assertEquals(1920 to 886, FrameGate.scaledSize(2340, 1080, 720))
        // 늘리지 않는다
        assertEquals(640 to 1386, FrameGate.scaledSize(640, 1387, 720))
    }
}
