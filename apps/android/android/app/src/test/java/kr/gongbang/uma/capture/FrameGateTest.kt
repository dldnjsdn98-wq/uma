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
    fun `캡처 크기는 짧은 변 720(넓은 화면 1080), 긴 변은 1920까지, 짝수로 맞춘다`() {
        // 폰 세로: 짧은 변 720(예전과 같다)
        assertEquals(720 to 1560, FrameGate.scaledSize(1080, 2340, 720))
        assertEquals(720 to 1680, FrameGate.scaledSize(1080, 2520, 720))
        // 폴드 펼침(폭/높이 0.9): 짧은 변 1080(예전 720×798)
        assertEquals(1080 to 1196, FrameGate.scaledSize(1812, 2008, 720))
        assertEquals(1080 to 1200, FrameGate.scaledSize(1080, 1200, 720))
        // maxShort가 1080보다 크면 그 값을 쓴다
        assertEquals(1440 to 1600, FrameGate.scaledSize(2160, 2400, 1440))
        // 가로 폰은 짧은 변 720
        assertEquals(1560 to 720, FrameGate.scaledSize(2340, 1080, 720))
        // 늘리지 않는다
        assertEquals(640 to 1386, FrameGate.scaledSize(640, 1387, 720))
    }

    @Test
    fun `passSimilar 동안은 같은 화면도 보내되 초당 장수 제한은 지키고, 시간이 지나면 원래대로`() {
        val g = FrameGate(fps = 2.0, threshold = 1.5, keepAliveMs = 2000)
        val same = IntArray(FrameGate.SIG * FrameGate.SIG) { 100 }
        assertTrue(g.offer(0, same))
        assertFalse(g.offer(500, same))
        g.passSimilar(600, 1500)
        assertTrue(g.tooSoon(900))
        assertTrue(g.offer(1000, same))
        assertTrue(g.offer(1500, same))
        assertFalse(g.passing(2100))
        assertFalse(g.offer(2100, same))
    }

    @Test
    fun `passSimilar는 3초를 넘지 않는다`() {
        val g = FrameGate(fps = 2.0, threshold = 1.5, keepAliveMs = 2000)
        g.passSimilar(0, 60_000)
        assertTrue(g.passing(2999))
        assertFalse(g.passing(3000))
    }

    @Test
    fun `비슷해서 거른 뒤에는 보낸 것보다 새 그림이 있다고 알리고, 보내면 지운다`() {
        val g = FrameGate(fps = 2.0, threshold = 1.5, keepAliveMs = 2000)
        val a = IntArray(FrameGate.SIG * FrameGate.SIG) { 100 }
        val nudged = IntArray(a.size) { 101 }
        assertTrue(g.offer(0, a))
        assertFalse(g.hasNewer)
        assertFalse(g.offer(500, nudged))
        assertTrue(g.hasNewer)
        assertTrue(g.keepAliveDue(2000))
        assertTrue(g.offer(2000, nudged))
        assertFalse(g.hasNewer)
    }

    @Test
    fun `다음에 볼 수 있을 때까지 남은 시간`() {
        val g = FrameGate(fps = 2.0, threshold = 1.5, keepAliveMs = 2000)
        g.offer(1000, IntArray(FrameGate.SIG * FrameGate.SIG))
        assertEquals(400L, g.waitMs(1100))
        assertEquals(0L, g.waitMs(1500))
    }

    @Test
    fun `sensitive면 목록 한 줄만큼의 작은 차이도 보낸다`() {
        val a = IntArray(FrameGate.SIG * FrameGate.SIG) { 100 }
        val oneRow = IntArray(a.size) { 101 }
        val g = FrameGate(fps = 2.0, threshold = 1.5, keepAliveMs = 2000)
        g.offer(0, a)
        assertFalse(g.offer(500, oneRow))
        assertTrue(g.offer(1000, oneRow, sensitive = true))
        assertFalse(g.offer(1500, oneRow, sensitive = true))
    }

    @Test
    fun `건너뛴 그림은 보내지 않고, 화면이 멈춰도 나중에 다시 보게 남긴다`() {
        val g = FrameGate(fps = 2.0, threshold = 1.5, keepAliveMs = 2000)
        g.offer(0, IntArray(FrameGate.SIG * FrameGate.SIG) { 100 })
        g.skip(1500)
        assertTrue(g.hasNewer)
        assertTrue(g.tooSoon(1600))
        assertFalse(g.keepAliveDue(1900)) // 보낸 시각은 그대로다
        assertTrue(g.keepAliveDue(2000))
    }
}
