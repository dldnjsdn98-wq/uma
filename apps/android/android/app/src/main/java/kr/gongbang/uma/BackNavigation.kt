package kr.gongbang.uma

/**
 * 시스템 뒤로가기(제스처·버튼) 판단. 안드로이드 API 없음(JVM 단위 테스트).
 * 순서: ① 앱 화면이 떠 있는 층(대화상자·드로어·메뉴)을 닫았으면 끝 → ② 앱 안 이전 화면이 있으면 뒤로 → ③ 첫 화면이면 기본 동작(앱을 뒤로 보냄).
 * 앞으로가기는 안드로이드에 시스템 제스처가 없어 다루지 않는다.
 */
object BackNavigation {
    enum class Action { HANDLED_BY_PAGE, GO_BACK, DEFAULT }

    /** JS가 `uma:back`을 처리했다고 돌려준 값(evaluateJavascript 결과 문자열 "true"/"false"/"null") */
    fun pageHandled(evalResult: String?): Boolean = evalResult?.trim() == "true"

    fun decide(pageHandled: Boolean, canGoBack: Boolean): Action = when {
        pageHandled -> Action.HANDLED_BY_PAGE
        canGoBack -> Action.GO_BACK
        else -> Action.DEFAULT
    }

    /** 페이지에 뒤로가기를 알리고 처리 여부를 돌려받는 스크립트(@uma/ui layers.ts의 BACK_EVENT) */
    const val SCRIPT =
        "(function(){var e=new CustomEvent('uma:back',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;})()"
}
