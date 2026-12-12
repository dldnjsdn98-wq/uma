package kr.gongbang.uma

/** 순수 판단(JVM 테스트): 캡처 중이면 VISIBLE(0), 아니면 실제 창 가시성 */
object PageVisibility {
    /** android.view.View.VISIBLE과 같은 값 */
    const val VISIBLE = 0

    fun effective(real: Int, keepVisible: Boolean): Int = if (keepVisible) VISIBLE else real
}
