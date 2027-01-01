package kr.gongbang.uma.capture

import java.util.concurrent.atomic.AtomicReference

/**
 * 화면 공유를 끝낸 까닭. 안드로이드 API 없음(JVM 단위 테스트).
 * [reason]은 JS에 알리는 값(AndroidEndReason)
 */
internal enum class CaptureEnd(val reason: String) {
    /** 앱이 멈췄다. 버블을 내릴지는 앱이 정한다 */
    APP("stopped"),

    /** 사용자가 상시 알림의 [중지]를 눌렀다 */
    NOTIFICATION("stopped"),

    /** 시스템이 끊었다(시스템 UI에서 공유를 멈춤, 다른 앱이 가져감). 버블을 남겨 공유가 끝났다고 알린다 */
    SYSTEM("ended"),
    ERROR("error"),
    ;

    /** 버블까지 내릴지. 남기면 버블 지킴이가 켜져 다른 알림이 뜬다(D493) */
    val hidesBubble: Boolean get() = this == NOTIFICATION

    companion object {
        /** 멈추라는 요청(ACTION_STOP)을 누가 보냈는지 */
        fun asked(fromApp: Boolean): CaptureEnd = if (fromApp) APP else NOTIFICATION
    }
}

/**
 * 공유 하나가 끝난 까닭. 먼저 온 것만 남긴다: 알림과 앱의 중지는 메인 스레드에서, 시스템의 중지 알림은 캡처 스레드에서 오고
 * 투영을 놓을 때도 중지 알림이 온다
 */
internal class FirstEnd {
    private val first = AtomicReference<CaptureEnd?>(null)

    /** 처음 온 까닭이면 적고 true */
    fun record(end: CaptureEnd): Boolean = first.compareAndSet(null, end)

    /** JS에 알리는 값. 아무도 끝내지 않고 서비스가 닫혔으면 멈춘 것으로 본다 */
    val reason: String get() = (first.get() ?: CaptureEnd.APP).reason
}
