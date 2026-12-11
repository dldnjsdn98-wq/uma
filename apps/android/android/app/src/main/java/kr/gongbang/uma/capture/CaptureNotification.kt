package kr.gongbang.uma.capture

/** 상시 알림(캡처 중) 구성 판단. 안드로이드 API 없음(JVM 단위 테스트) */
object CaptureNotification {
    /** [버블 띄우기]는 버블이 꺼져 있고 "다른 앱 위에 표시" 권한이 있을 때만 보인다 */
    fun showBubbleAction(bubbleShown: Boolean, overlayPermitted: Boolean): Boolean = !bubbleShown && overlayPermitted
}
