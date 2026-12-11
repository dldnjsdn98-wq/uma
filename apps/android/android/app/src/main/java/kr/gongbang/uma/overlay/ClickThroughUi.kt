package kr.gongbang.uma.overlay

/**
 * 클릭 통과 상태 표시 판단(안드로이드 API 없음, JVM 단위 테스트).
 * 켜져 있으면 패널을 누를 수 없으므로 버블에 분명히 표시하고, 끄는 방법(버블 길게 누르기)을 알려 준다.
 */
object ClickThroughUi {
    data class BubbleStyle(val ringDp: Int, val iconAlpha: Float)

    enum class Toast { HOW_TO_OFF, TURNED_ON, TURNED_OFF }

    /** 버블: 켜짐 = 강조색 테두리 3dp + 아이콘 흐리게, 꺼짐 = 테두리 없음 */
    fun bubble(clickThrough: Boolean): BubbleStyle =
        if (clickThrough) BubbleStyle(ringDp = 3, iconAlpha = 0.55f) else BubbleStyle(ringDp = 0, iconAlpha = 1f)

    /**
     * 알림 문구: 처음 켜면(어디서 켰든) "버블을 길게 눌러 끄기" 한 번,
     * 그 뒤 버블 길게 누르기로 바꾸면 "켜짐/꺼짐", 패널·앱에서 바꾸면 띠가 보이므로 알리지 않는다.
     */
    fun toast(on: Boolean, fromBubble: Boolean, hintShownBefore: Boolean): Toast? = when {
        on && !hintShownBefore -> Toast.HOW_TO_OFF
        fromBubble -> if (on) Toast.TURNED_ON else Toast.TURNED_OFF
        else -> null
    }
}
