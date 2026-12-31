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

/**
 * 상시 알림을 다시 그리거나 지워도 되는지(D490). 서비스가 멈추기 시작하면 시스템이 알림을 먼저 걷고 onDestroy는 나중에 온다. 그 사이에
 * 다시 그리면 서비스와 상관없는 보통 알림으로 새로 남아 아무도 지우지 않는다. 서비스가 새로 떠도 이어지도록 앱에 하나만 둔다.
 * 안드로이드 API 없음(JVM 단위 테스트). 시스템의 중지 알림은 캡처 스레드에서 온다.
 */
internal class CaptureNotice {
    /** 지금 알림을 띄운 공유 번호. 없으면 0 */
    private var owner = 0
    private var ending = false

    /** 이 공유의 알림을 띄웠다 */
    @Synchronized
    fun raised(session: Int) {
        owner = session
        ending = false
    }

    /** 이 공유를 끝내기 시작했다: 이제 다시 그리지 않는다 */
    @Synchronized
    fun ending(session: Int) {
        if (owner == session) ending = true
    }

    @Synchronized
    fun canRefresh(session: Int): Boolean = session != 0 && owner == session && !ending

    /**
     * 이 공유의 서비스가 끝났거나, 맡은 공유가 없는데(0) 알림의 단추가 눌렸다. 알림을 지워야 하면 true.
     * 그사이 다른 공유가 띄운 알림이면 false
     */
    @Synchronized
    fun closed(session: Int): Boolean {
        if (owner != 0 && owner != session) return false
        owner = 0
        ending = false
        return true
    }
}
