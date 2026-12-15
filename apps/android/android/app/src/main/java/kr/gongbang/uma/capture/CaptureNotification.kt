package kr.gongbang.uma.capture

/** 상시 알림(캡처 중) 구성 판단. 안드로이드 API 없음(JVM 단위 테스트) */
object CaptureNotification {
    enum class BubbleAction { SHOW, HIDE, NONE }

    /**
     * 버블 단추: 버블이 꺼져 있으면 [버블 띄우기](권한이 있을 때만), 떠 있으면 [버블 숨기기].
     * 패널의 [닫기]는 패널만 접으므로, 버블(오버레이)을 끄는 길은 여기와 앱이다.
     */
    fun bubbleAction(bubbleShown: Boolean, overlayPermitted: Boolean): BubbleAction = when {
        bubbleShown -> BubbleAction.HIDE
        overlayPermitted -> BubbleAction.SHOW
        else -> BubbleAction.NONE
    }
}
