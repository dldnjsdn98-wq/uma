package kr.gongbang.uma.quick

import android.content.Context
import android.content.Intent

/**
 * 연결한 뒤 게임을 앞으로 가져온다(T19b, D349). 앱 아이콘을 누른 것과 같은 일만 한다: 게임을 누르거나 조작하지 않는다.
 * 켜져 있던 게임은 하던 자리로 돌아온다.
 */
object GameFront {
    /**
     * 한국판의 패키지 이름. 웹 검색으로만 찾았고 Google Play나 실제 폰에서 확인하지 못했다(D349).
     * 틀렸으면 그 앱이 없으므로 앱을 뒤로 보내기만 한다. 바꾸면 매니페스트의 queries도 함께 바꾼다.
     */
    const val PACKAGE = "com.kakaogames.umamusume"

    /**
     * 게임을 열고, 없거나 열 수 없으면 앱을 뒤로 보낸다. 앱이 앞에 있을 때만 연다: 허락 창에서 앱 하나만 공유하면
     * 시스템이 그 앱을 이미 앞에 띄웠으므로 다른 앱으로 덮지 않는다. 둘 다 못 하면 false
     */
    fun go(front: Boolean, open: () -> Boolean, back: () -> Boolean): Boolean = (front && open()) || back()

    /** 여는 데 쓸 것이 없거나(설치 안 됨) 여는 중에 막히면 false */
    fun <T : Any> open(find: () -> T?, start: (T) -> Unit): Boolean = try {
        find()?.let(start) != null
    } catch (e: RuntimeException) { // ActivityNotFoundException, SecurityException
        false
    }

    /** 게임의 시작 화면. 홈의 아이콘과 같은 모양이어야 한다: 패키지를 남기면 켜져 있던 게임 위에 시작 화면이 하나 더 쌓일 수 있다 */
    fun launchIntent(context: Context): Intent? =
        context.packageManager.getLaunchIntentForPackage(PACKAGE)?.setPackage(null)
}
