package kr.gongbang.uma.capture

/**
 * 최신 프레임 한 장과 기다리는 요청들. JS가 `nextFrame(afterSeq)`로 당겨 가므로 버퍼를 쌓지 않는다:
 * 처리가 밀리면 중간 프레임은 덮어써서 버린다. 안드로이드 API를 쓰지 않는다(JVM 단위 테스트).
 */
class FrameMailbox {
    data class Frame(
        val seq: Int,
        val at: Long,
        val width: Int,
        val height: Int,
        val mime: String,
        val data: String,
        /** 잘라 낸 게임 영역(원본 프레임 좌표). 자르지 않았으면 null */
        val area: GameArea.Rect? = null,
        val fullWidth: Int = width,
        val fullHeight: Int = height,
        /** 게임 영역을 정한 이유(진단용) */
        val areaNote: String? = null,
        /** 영역 후보(보낸 프레임 좌표, 예: 넓은 화면의 가운데 기둥). 파이프라인이 전체와 겨뤄 고른다 */
        val candidates: List<GameArea.Rect> = emptyList(),
        /** 지금까지 알림 겹침으로 보내지 않은 프레임 수(진단용) */
        val held: Int = 0,
        /** 이 프레임에 찍힌 우리 오버레이(버블·패널) 사각형(보낸 프레임 좌표). 전체 화면 공유일 때만 */
        val occlusions: List<GameArea.Rect> = emptyList(),
        /** 찍을 때 우리 앱이 앞에 있었는지([AppFront]) */
        val appInFront: Boolean = false,
    )

    class Waiter internal constructor(val afterSeq: Int, internal val cb: (Frame?) -> Unit) {
        internal var done = false
    }

    private val lock = Any()
    private var latest: Frame? = null
    private var nextSeq = 1
    private val waiters = ArrayList<Waiter>()

    /** 새 캡처 세션: 순번을 1부터 다시 매기고, 남은 요청은 빈 값으로 끝낸다 */
    fun reset() {
        val pending = synchronized(lock) {
            latest = null
            nextSeq = 1
            drain()
        }
        pending.forEach { it.cb(null) }
    }

    /** 프레임을 올린다(순번은 여기서 매긴다). 기다리던 요청에 바로 넘긴다 */
    fun publish(
        at: Long,
        width: Int,
        height: Int,
        mime: String,
        data: String,
        area: GameArea.Rect? = null,
        fullWidth: Int = width,
        fullHeight: Int = height,
        areaNote: String? = null,
        candidates: List<GameArea.Rect> = emptyList(),
        held: Int = 0,
        occlusions: List<GameArea.Rect> = emptyList(),
        appInFront: Boolean = false,
    ): Frame {
        val (frame, ready) = synchronized(lock) {
            val f = Frame(nextSeq++, at, width, height, mime, data, area, fullWidth, fullHeight, areaNote, candidates, held, occlusions, appInFront)
            latest = f
            val ready = waiters.filter { it.afterSeq < f.seq }
            ready.forEach { it.done = true }
            waiters.removeAll(ready.toSet())
            f to ready
        }
        ready.forEach { it.cb(frame) }
        return frame
    }

    /**
     * 마지막 프레임을 새 순번·시각으로 다시 올린다(화면이 멈췄을 때 keepAlive). 없으면 null.
     * appInFront: 그림이 지금 화면과 같으면 지금 값(앱이 사라지는 동안 찍힌 뒤로 게임이 멈춰 있을 수 있다), 새 그림을 보류하는
     * 중이라 지금 화면이 아닐 수 있으면 null(찍을 때의 값 그대로)
     */
    fun republish(at: Long, appInFront: Boolean? = null): Frame? {
        val last = synchronized(lock) { latest } ?: return null
        return publish(
            at,
            last.width,
            last.height,
            last.mime,
            last.data,
            last.area,
            last.fullWidth,
            last.fullHeight,
            last.areaNote,
            last.candidates,
            last.held,
            last.occlusions,
            appInFront ?: last.appInFront,
        )
    }

    /**
     * afterSeq보다 새 프레임이 있으면 바로 cb, 없으면 기다린다. 돌려준 Waiter로 시간 초과를 처리한다(timeout).
     */
    fun await(afterSeq: Int, cb: (Frame?) -> Unit): Waiter {
        val w = Waiter(afterSeq, cb)
        val now = synchronized(lock) {
            val f = latest
            if (f != null && f.seq > afterSeq) {
                w.done = true
                f
            } else {
                waiters.add(w)
                null
            }
        }
        if (now != null) cb(now)
        return w
    }

    /** 아직 끝나지 않았으면 빈 값으로 끝낸다 */
    fun timeout(w: Waiter) {
        val fire = synchronized(lock) {
            if (w.done) false else {
                w.done = true
                waiters.remove(w)
                true
            }
        }
        if (fire) w.cb(null)
    }

    /** 세션 종료: 기다리던 요청을 모두 빈 값으로 끝낸다 */
    fun end() {
        val pending = synchronized(lock) { drain() }
        pending.forEach { it.cb(null) }
    }

    val waiting: Int get() = synchronized(lock) { waiters.size }

    private fun drain(): List<Waiter> {
        val all = waiters.toList()
        all.forEach { it.done = true }
        waiters.clear()
        return all
    }
}
