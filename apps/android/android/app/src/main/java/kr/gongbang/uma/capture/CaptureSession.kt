package kr.gongbang.uma.capture

import java.util.concurrent.CopyOnWriteArraySet

/**
 * 플러그인(JS 쪽)과 포그라운드 서비스가 함께 쓰는 캡처 세션 상태.
 * 프레임은 메모리(FrameMailbox)에만 있고 파일·네트워크로 내보내지 않는다.
 */
object CaptureSession {
    val mailbox = FrameMailbox()

    /** 네이티브가 올린 수 · JS 요청 수 · 넘긴 수(뒤에서 처리가 멈추는지 진단) */
    val flow = FrameFlow()

    private val turn = CaptureTurn()

    val running: Boolean get() = turn.running

    /** 도는 중이거나, 허락을 받고 시작하는 중(이때 실패해도 JS에 끝났다고 알린다) */
    internal val active: Boolean get() = turn.active

    /** 새 시작 요청이 허락 창 없이 지금 공유를 함께 써도 되는지 */
    internal val joinable: Boolean get() = turn.joinable

    /** 마지막 공유가 끝난 이유. 끝난 뒤의 nextFrame에 실어, 종료 알림을 놓친 쪽도 알게 한다 */
    internal val lastEnd: String get() = turn.lastEnd

    /** 멈추라고 했다(끝나는 것은 서비스가 닫힐 때) */
    internal fun stopping() = turn.stopping()

    /** 점검용 통계(본 프레임 수·검은 프레임 수·마지막 크기·알림이 겹쳐 버린 수). 그림은 남기지 않는다 */
    data class Stats(val frames: Int, val black: Int, val width: Int, val height: Int, val held: Int = 0)

    @Volatile
    var stats = Stats(0, 0, 0, 0)
        private set

    internal fun count(black: Boolean, width: Int, height: Int) {
        val s = stats
        stats = s.copy(frames = s.frames + 1, black = s.black + if (black) 1 else 0, width = width, height = height)
    }

    internal fun held() {
        stats = stats.copy(held = stats.held + 1)
    }

    /** 지금 쓰는 게임 영역(원본 프레임 좌표, 점검 화면·진단용). 아직 못 찾았으면 null */
    @Volatile
    var area: GameArea.Rect? = null
        internal set

    /** 마지막으로 보낸 프레임이 화면의 어디였는지(테두리를 화면 좌표로 되돌릴 때, TRN-12). 아직 없으면 null */
    @Volatile
    var view: CaptureView? = null
        private set

    /** 인식이 끝난 뒤 처리 중이던 프레임이 늦게 값을 되살리지 않게, 끝내기([ended])와 같은 잠금 안에서 쓴다 */
    @Synchronized
    internal fun updateView(v: CaptureView?) {
        view = if (running) v else null
    }

    @Synchronized
    private fun endTurn(id: Int, reason: String): Boolean {
        if (!turn.end(id, reason)) return false
        view = null
        return true
    }

    /** 이 세션의 캡처에 우리 오버레이가 찍히는지(전체 화면 공유). 패널이 열린 프레임에서 정한다. 모르면 null */
    @Volatile
    var overlayCaptured: Boolean? = null
        internal set

    /** 우리 앱이 앞에 있는지(MainActivity가 알린다). 공유와 상관없이 이어지므로 새 공유에서 지우지 않는다 */
    internal val appFront = AppFront()

    /** 게임 영역을 그렇게 정한 이유(진단용, 예: "위 40(막대 40)") */
    @Volatile
    var areaNote: String? = null
        internal set

    /** 비슷한 프레임 거르기를 잠깐 멈추라는 요청을 캡처 서비스로 넘긴다. 캡처 중이 아니면 null */
    @Volatile
    internal var passSimilar: ((Long) -> Unit)? = null

    private val endListeners = CopyOnWriteArraySet<(String) -> Unit>()

    fun addEndListener(l: (String) -> Unit) {
        endListeners.add(l)
    }

    fun removeEndListener(l: (String) -> Unit) {
        endListeners.remove(l)
    }

    private val runningListeners = CopyOnWriteArraySet<(Boolean) -> Unit>()

    /** 캡처가 돌기 시작·끝날 때(true/false). MainActivity가 WebView를 '보이는 중'으로 둘지 정한다 */
    fun addRunningListener(l: (Boolean) -> Unit) {
        runningListeners.add(l)
    }

    fun removeRunningListener(l: (Boolean) -> Unit) {
        runningListeners.remove(l)
    }

    /** 새 공유를 연다. 돌려준 번호로 [started]·[ended]를 부른다 */
    internal fun starting(): Int {
        mailbox.reset()
        stats = Stats(0, 0, 0, 0)
        area = null
        areaNote = null
        view = null
        overlayCaptured = null
        flow.reset(android.os.SystemClock.elapsedRealtime())
        return turn.begin()
    }

    internal fun started(id: Int) {
        check(turn.started(id)) { "session is over" }
        runningListeners.forEach { it(true) }
    }

    /** reason: 'stopped'(앱이나 알림에서 멈춤) · 'ended'(시스템 회수) · 'error'. [CaptureEnd] */
    internal fun ended(id: Int, reason: String) {
        if (!endTurn(id, reason)) return
        mailbox.end()
        endListeners.forEach { it(reason) }
        runningListeners.forEach { it(false) }
    }
}
