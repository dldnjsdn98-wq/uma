package kr.gongbang.uma.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FrameFlowTest {
    @Test
    fun countsPublishedRequestedDelivered() {
        val f = FrameFlow()
        f.reset(0)
        f.onRequest(100)
        f.onPublished()
        f.onDelivered()
        f.onPublished()
        val s = f.snapshot(2100)
        assertEquals(FrameFlow.Snapshot(2, 1, 1, 2000), s)
        assertEquals("올림 2 · 요청 1 · 넘김 1 · 마지막 요청 2초 전", f.summary(s))
    }

    @Test
    fun stallIsReportedOnceWhenNativeKeepsPublishingButJsStopsAsking() {
        val f = FrameFlow()
        f.reset(0)
        f.onRequest(1000)
        repeat(FrameFlow.MIN_BACKLOG) { f.onPublished() }
        // 시간이 덜 지났으면 아니다
        assertFalse(f.stalledOnce(1000 + FrameFlow.STALL_MS - 1))
        assertTrue(f.stalledOnce(1000 + FrameFlow.STALL_MS))
        // 같은 멈춤에서는 한 번만
        assertFalse(f.stalledOnce(1000 + FrameFlow.STALL_MS * 3))
        // JS가 다시 요청하면 다시 센다
        f.onRequest(60_000)
        assertFalse(f.stalledOnce(60_000 + FrameFlow.STALL_MS))
        repeat(FrameFlow.MIN_BACKLOG) { f.onPublished() }
        assertTrue(f.stalledOnce(60_000 + FrameFlow.STALL_MS))
    }

    @Test
    fun quietScreenWithoutNewFramesIsNotAStall() {
        // 네이티브도 안 올렸으면(화면 정지·keepAlive 전) 멈춤이 아니다
        val f = FrameFlow()
        f.reset(0)
        f.onRequest(0)
        f.onPublished()
        assertFalse(f.stalledOnce(FrameFlow.STALL_MS * 2))
    }

    @Test
    fun `요청이 한 번도 없던 공유(폰 준비의 시험)는 멈춤으로 보지 않는다`() {
        val f = FrameFlow()
        f.reset(0)
        repeat(100) { f.onPublished() }
        assertFalse(f.stalledOnce(60_000))
        f.onRequest(60_000)
        repeat(FrameFlow.MIN_BACKLOG) { f.onPublished() }
        assertTrue(f.stalledOnce(60_000 + FrameFlow.STALL_MS))
    }
}
