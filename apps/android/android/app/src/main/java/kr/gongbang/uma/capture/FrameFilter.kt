package kr.gongbang.uma.capture

/**
 * 그림 한 장을 보낼지 정하는 두 거르기([FrameGate] 비슷한 그림, [OverlayGuard] 위쪽 알림)의 순서와,
 * 화면이 멈췄을 때 할 일. 안드로이드 API를 쓰지 않는다(JVM 단위 테스트). 캡처 스레드에서만 쓴다.
 */
internal class FrameFilter(private val gate: FrameGate, private val guard: OverlayGuard) {
    /** 화면이 멈춰 새 그림이 없을 때 할 일 */
    enum class Idle { NONE, REPEAT, LOOK_AGAIN }

    /** 보류한 그림이 있는지 */
    val holding: Boolean get() = guard.holding

    /** 서명을 보고 이 그림을 더 볼지 */
    fun look(now: Long, sig: IntArray, sensitive: Boolean): Boolean = gate.offer(now, sig, sensitive)

    /**
     * 게임 영역의 밝기 격자를 보고 보낼지. 알림이 겹쳐 보이면 보류한다(false). 보류한 그림은 아직 보내지 않은 새 그림으로 남긴다:
     * 화면이 그대로 멈춰도 [idle]이 다시 보게 해, 보류 시간이 지나면 받아들인다(D293)
     */
    fun settle(now: Long, grid: IntArray): Boolean {
        if (guard.offer(now, grid)) return true
        gate.skip(now)
        return false
    }

    /** noView = 화면 정보가 비어 있어 다시 처리해야 채워진다 */
    fun idle(now: Long, noView: Boolean): Idle = when {
        !gate.keepAliveDue(now) -> Idle.NONE
        gate.hasNewer || noView -> Idle.LOOK_AGAIN
        else -> Idle.REPEAT
    }
}
