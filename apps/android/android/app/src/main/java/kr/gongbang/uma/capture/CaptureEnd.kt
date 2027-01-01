package kr.gongbang.uma.capture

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
