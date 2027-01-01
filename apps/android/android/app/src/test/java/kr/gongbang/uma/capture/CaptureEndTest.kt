package kr.gongbang.uma.capture

import java.util.concurrent.CyclicBarrier
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureEndTest {
    @Test
    fun `알림의 중지는 앱에서 멈춘 것과 같게 알리고 버블도 내린다(D493)`() {
        val end = CaptureEnd.asked(fromApp = false)
        assertEquals("stopped", end.reason)
        assertTrue(end.hidesBubble)
    }

    @Test
    fun `앱이 멈추면 버블은 앱이 정한다`() {
        val end = CaptureEnd.asked(fromApp = true)
        assertEquals("stopped", end.reason)
        assertFalse(end.hidesBubble)
    }

    @Test
    fun `시스템이 끊으면 버블을 남겨 공유가 끝났다고 알린다`() {
        assertEquals("ended", CaptureEnd.SYSTEM.reason)
        assertFalse(CaptureEnd.SYSTEM.hidesBubble)
    }

    @Test
    fun `시작하지 못하면 오류로 알린다`() {
        assertEquals("error", CaptureEnd.ERROR.reason)
        assertFalse(CaptureEnd.ERROR.hidesBubble)
    }

    @Test
    fun `먼저 온 까닭을 뒤의 것이 덮지 않는다`() {
        val stopped = FirstEnd()
        assertTrue(stopped.record(CaptureEnd.NOTIFICATION))
        assertFalse(stopped.record(CaptureEnd.SYSTEM)) // 투영을 놓으며 온 중지 알림
        assertEquals("stopped", stopped.reason)
        val revoked = FirstEnd()
        revoked.record(CaptureEnd.SYSTEM)
        revoked.record(CaptureEnd.NOTIFICATION)
        assertEquals("ended", revoked.reason)
    }

    @Test
    fun `아무도 끝내지 않고 서비스가 닫히면 멈춘 것으로 알린다`() {
        assertEquals("stopped", FirstEnd().reason)
    }

    @Test
    fun `두 스레드가 함께 적으면 하나만 받아들인다`() {
        repeat(200) {
            val end = FirstEnd()
            val gate = CyclicBarrier(2)
            val wins = AtomicInteger()
            val threads = listOf(CaptureEnd.NOTIFICATION, CaptureEnd.SYSTEM).map { cause ->
                thread {
                    gate.await()
                    if (end.record(cause)) wins.incrementAndGet()
                }
            }
            threads.forEach { it.join() }
            assertEquals(1, wins.get())
        }
    }
}
