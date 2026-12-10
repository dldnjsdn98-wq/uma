package kr.gongbang.uma.capture

import java.util.concurrent.CopyOnWriteArraySet

/**
 * 플러그인(JS 쪽)과 포그라운드 서비스가 함께 쓰는 캡처 세션 상태.
 * 프레임은 메모리(FrameMailbox)에만 있고 파일·네트워크로 내보내지 않는다.
 */
object CaptureSession {
    val mailbox = FrameMailbox()

    @Volatile
    var running: Boolean = false
        internal set

    /** 허락을 받고 서비스를 띄웠지만 아직 첫 설정 전(이때 실패해도 JS에 끝났다고 알린다) */
    @Volatile
    internal var pending: Boolean = false

    private val endListeners = CopyOnWriteArraySet<(String) -> Unit>()

    fun addEndListener(l: (String) -> Unit) {
        endListeners.add(l)
    }

    fun removeEndListener(l: (String) -> Unit) {
        endListeners.remove(l)
    }

    internal fun starting() {
        mailbox.reset()
        pending = true
    }

    internal fun started() {
        running = true
        pending = false
    }

    /** reason: 'stopped'(앱이 멈춤) · 'ended'(알림의 중지·시스템 회수) · 'error' */
    internal fun ended(reason: String) {
        if (!running && !pending) return
        running = false
        pending = false
        mailbox.end()
        endListeners.forEach { it(reason) }
    }
}
