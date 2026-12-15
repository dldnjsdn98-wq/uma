package kr.gongbang.uma.overlay

/**
 * 버블만 띄워 둔 동안(화면 캡처 없이) 앱 프로세스를 지킬지. 오버레이 창은 앱 프로세스에 붙어 있어,
 * 앱을 오래 뒤에 두면 시스템이 프로세스와 함께 버블을 거둘 수 있다. 캡처 중에는 캡처 서비스(포그라운드)가 지키므로
 * 따로 돌리지 않는다(알림이 둘 생기지 않게). 안드로이드 API 없음(JVM 테스트).
 */
object OverlayKeepAlive {
    fun shouldRun(bubbleShown: Boolean, capturing: Boolean): Boolean = bubbleShown && !capturing
}
