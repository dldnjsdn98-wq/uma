package kr.gongbang.uma.overlay

/**
 * 버블만 띄워 둔 동안(화면 캡처 없이) 앱 프로세스를 지킬지. 오버레이 창은 앱 프로세스에 붙어 있어,
 * 앱을 오래 뒤에 두면 시스템이 프로세스와 함께 버블을 거둘 수 있다. 캡처 중에는 캡처 서비스(포그라운드)가 지키므로
 * 따로 돌리지 않는다(알림이 둘 생기지 않게). 안드로이드 API 없음(JVM 테스트).
 */
object OverlayKeepAlive {
    fun shouldRun(bubbleShown: Boolean, capturing: Boolean): Boolean = bubbleShown && !capturing
}

/**
 * 지킴이 서비스를 언제 켜고 끌지. 안드로이드는 startForegroundService 뒤 서비스가 startForeground를 부르기 전에 밖에서 멈추면
 * 앱을 끝낸다(ForegroundServiceDidNotStartInTimeException, D237). 그래서 시작하는 중에는 멈추지 않고, 서비스가 뜬 뒤
 * 필요 없어졌으면 스스로 멈춘다. 안드로이드 API 없음(JVM 테스트).
 */
class KeepAliveSwitch {
    enum class Action { START, STOP, NONE }

    private enum class State { IDLE, STARTING, RUNNING }

    private var state = State.IDLE
    private var wanted = false

    /** 돌아야 하는지가 정해졌다. 지금 할 일을 돌려준다 */
    @Synchronized
    fun want(run: Boolean): Action {
        wanted = run
        return when {
            run && state == State.IDLE -> {
                state = State.STARTING
                Action.START
            }
            !run && state == State.RUNNING -> {
                state = State.IDLE
                Action.STOP
            }
            else -> Action.NONE
        }
    }

    /** 서비스가 startForeground를 마쳤다. 계속 돌아야 하면 true, 그사이 필요 없어졌으면 false(스스로 멈춘다) */
    @Synchronized
    fun entered(): Boolean {
        state = if (wanted) State.RUNNING else State.IDLE
        return wanted
    }

    /** 시작하지 못했다. 다음에 상태가 바뀌면 다시 해 본다 */
    @Synchronized
    fun failed() {
        state = State.IDLE
    }

    /** 서비스가 없어졌다. 멈춘 뒤 바로 다시 시작했으면(STARTING) 앞 서비스의 끝이므로 새 시작은 그대로 둔다 */
    @Synchronized
    fun destroyed() {
        if (state == State.RUNNING) state = State.IDLE
    }
}
