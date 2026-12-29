package kr.gongbang.uma.capture

/**
 * 화면을 찍을 때 우리 앱이 앞에 있었는지. 전체 화면을 공유하면 우리 앱도 찍히므로, 앱이 모르는 화면이 게임인지 우리 앱인지
 * 이것으로 가른다([지금 화면 저장], D343). 앱의 수명 알림은 메인 스레드에서, 묻기는 캡처 스레드에서 한다.
 * 안드로이드 API를 쓰지 않는다(JVM 단위 테스트).
 */
class AppFront {
    @Volatile
    private var front = false

    @Volatile
    private var leftAt = Long.MIN_VALUE / 2

    /** 우리 앱이 화면을 다 차지해 게임이 보이지 않는다. 화면 분할처럼 함께 보이면 false */
    @Volatile
    var covers = false
        private set

    fun resumed(split: Boolean = false) {
        front = true
        covers = !split
    }

    /** split: 화면 분할처럼 앱이 뒤로 가지 않고 게임과 함께 보인다. 그동안은 앞에 있는 것으로 본다 */
    fun paused(now: Long, split: Boolean) {
        covers = false
        if (!split) left(now)
    }

    fun stopped(now: Long) {
        covers = false
        left(now)
    }

    private fun left(now: Long) {
        if (!front) return
        // 묻는 쪽이 둘 사이에 보아도 앞에 있는 것으로 답하게, 나간 시각을 먼저 적는다
        leftAt = now
        front = false
    }

    /** 이 시각에 찍은 그림에 우리 앱이 보일 수 있는지 */
    fun at(now: Long): Boolean = front || now - leftAt < LEAVE_MS

    companion object {
        /** 뒤로 간 뒤에도 이만큼은 앱이 사라지는 움직임이 찍힐 수 있다 */
        const val LEAVE_MS = 1000L
    }
}
