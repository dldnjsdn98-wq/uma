package kr.gongbang.uma.quick

/**
 * 빠른 설정 타일과 앱 아이콘 바로 가기(T19b)가 앱 화면에 남기는 '연결해 줘' 한 번. 앱 화면(JS)이 가져가면 사라진다.
 * Intent에 싣지 않는다: MainActivity는 다른 앱도 열 수 있어, 거기에 실으면 다른 앱이 화면 공유 허락 창을 띄우게 할 수 있다.
 */
object QuickStart {
    enum class Action { OPEN_PANEL, CONNECT }

    @Volatile
    var waiting = false
        private set

    fun request() {
        waiting = true
    }

    @Synchronized
    fun take(): Boolean = waiting.also { waiting = false }

    /** 이미 화면을 읽는 중이면 패널을 편다. 패널을 띄우지 못하면(권한 없음) 앱을 연다 */
    fun decide(running: Boolean, showBubble: () -> Boolean): Action =
        if (running && showBubble()) Action.OPEN_PANEL else Action.CONNECT
}
