package kr.gongbang.uma.capture

/**
 * 화면 공유 한 번(차례)의 시작과 끝. 차례마다 번호가 있어, 앞 차례의 늦은 끝이 새 차례를 끝내거나
 * 새 차례의 끝이 빠지지 않는다. 안드로이드 API를 쓰지 않는다(JVM 단위 테스트).
 */
internal class CaptureTurn {
    private var id = 0

    /** 허락을 받고 서비스를 띄웠지만 아직 첫 설정 전 */
    @Volatile
    var pending = false
        private set

    @Volatile
    var running = false
        private set

    /** 멈추라고 했지만 아직 끝나지 않음 */
    @Volatile
    private var stopping = false

    /** 마지막 차례가 끝난 이유 */
    @Volatile
    var lastEnd = "ended"
        private set

    val active: Boolean get() = running || pending

    /** 새 시작 요청이 지금 공유를 함께 써도 되는지. 멈추는 중인 공유에 붙으면 곧바로 끊긴다 */
    val joinable: Boolean get() = active && !stopping

    /** 새 차례를 연다. 끝낼 때 이 번호를 낸다 */
    @Synchronized
    fun begin(): Int {
        running = false
        pending = true
        stopping = false
        return ++id
    }

    /** 이미 끝난 차례면 false */
    @Synchronized
    fun started(turn: Int): Boolean {
        if (turn != id || !pending) return false
        pending = false
        running = true
        return true
    }

    @Synchronized
    fun stopping() {
        if (active) stopping = true
    }

    /** 지금 차례를 끝냈으면 true(한 번만). 앞 차례의 늦은 끝이면 false */
    @Synchronized
    fun end(turn: Int, reason: String): Boolean {
        if (turn != id || !active) return false
        pending = false
        running = false
        stopping = false
        lastEnd = reason
        return true
    }
}
