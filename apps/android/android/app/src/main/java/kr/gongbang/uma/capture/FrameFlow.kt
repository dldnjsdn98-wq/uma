package kr.gongbang.uma.capture

/**
 * 네이티브가 올린 프레임과 JS가 받아 간 프레임을 세어 비교한다(앱이 뒤에 있을 때 처리가 멈추는지 진단).
 *  - published: 메일함에 올린 수(새 프레임 + keepAlive 재게시)
 *  - requests: JS가 nextFrame으로 다음 프레임을 달라고 한 수(처리 루프가 한 바퀴 돌 때마다 하나)
 *  - delivered: JS에 실제로 넘긴 수
 * 네이티브는 계속 올리는데 JS 요청이 끊기면 JS 쪽(WebView) 멈춤이다. 안드로이드 API 없음(JVM 테스트).
 */
class FrameFlow {
    data class Snapshot(
        val published: Int,
        val requests: Int,
        val delivered: Int,
        /** 마지막 요청 뒤 지난 시간(ms). 요청이 없었으면 시작 뒤 지난 시간 */
        val sinceRequestMs: Long,
    )

    private var published = 0
    private var requests = 0
    private var delivered = 0
    private var startedAt = 0L
    private var lastRequestAt = 0L
    private var publishedAtLastRequest = 0
    private var warned = false

    @Synchronized
    fun reset(now: Long) {
        published = 0
        requests = 0
        delivered = 0
        startedAt = now
        lastRequestAt = now
        publishedAtLastRequest = 0
        warned = false
    }

    @Synchronized
    fun onPublished() {
        published++
    }

    @Synchronized
    fun onRequest(now: Long) {
        requests++
        lastRequestAt = now
        publishedAtLastRequest = published
        warned = false
    }

    @Synchronized
    fun onDelivered() {
        delivered++
    }

    @Synchronized
    fun snapshot(now: Long) = Snapshot(published, requests, delivered, now - lastRequestAt)

    /**
     * JS 처리 루프가 멈췄는지: 마지막 요청 뒤 STALL_MS가 지났고 그동안 네이티브는 MIN_BACKLOG장 넘게 올렸다.
     * 요청이 한 번도 없었으면 멈춤이 아니다: 폰 준비의 시험은 프레임을 받지 않고 수만 센다.
     * 한 번 멈춤에 한 번만 true(다음 요청이 오면 다시 센다) — 로그를 한 번만 남기려고.
     */
    @Synchronized
    fun stalledOnce(now: Long): Boolean {
        if (warned || requests == 0) return false
        val stalled = now - lastRequestAt >= STALL_MS && published - publishedAtLastRequest >= MIN_BACKLOG
        if (stalled) warned = true
        return stalled
    }

    fun summary(s: Snapshot): String =
        "올림 ${s.published} · 요청 ${s.requests} · 넘김 ${s.delivered} · 마지막 요청 ${s.sinceRequestMs / 1000}초 전"

    companion object {
        const val STALL_MS = 15_000L
        const val MIN_BACKLOG = 3
    }
}
