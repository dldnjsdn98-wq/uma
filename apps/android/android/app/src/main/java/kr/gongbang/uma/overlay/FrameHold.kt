package kr.gongbang.uma.overlay

/**
 * 우리 오버레이가 바뀌는 중이라 프레임을 보내면 안 되는 때(안드로이드 API 없음, JVM 단위 테스트).
 * 창을 바꾼 뒤에도 앞서 찍힌 그림이 늦게 올 수 있어 잠깐 더 둔다. 메인 스레드에서 바꾸고 캡처 스레드가 읽는다.
 */
class FrameHold {
    private var dragging = false
    private var settleUntil = 0L

    /** 이 시각(elapsedRealtime) 전의 프레임은 보내지 않는다 */
    @Volatile
    var until = 0L
        private set

    /** 버블을 끌기 시작했다: 움직이는 버블과 닫기 자리가 찍힌다 */
    fun dragStarted() {
        dragging = true
        update()
    }

    fun dragEnded(now: Long) {
        dragging = false
        changed(now)
    }

    /** 창의 모습이 한 번에 바뀌었다(테마 색) */
    fun changed(now: Long) {
        settleUntil = now + SETTLE_MS
        update()
    }

    private fun update() {
        until = if (dragging) Long.MAX_VALUE else settleUntil
    }

    companion object {
        const val SETTLE_MS = 400L
    }
}
