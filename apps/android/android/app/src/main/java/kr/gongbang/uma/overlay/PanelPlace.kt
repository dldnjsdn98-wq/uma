package kr.gongbang.uma.overlay

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kr.gongbang.uma.overlay.OverlayGeometry.Box
import kr.gongbang.uma.overlay.OverlayGeometry.Insets

/**
 * 패널을 옮기거나 크기를 바꾼 적이 없을 때의 자리와 크기(T24, 안드로이드 API 없음). 게임은 9:16보다 긴 화면에서는 폭에,
 * 넓은 화면에서는 높이에 맞춰 커지므로, 가운데 9:16 세로 기둥의 폭(u)으로 잰다. 비율은 육성 화면의 실제 캡처에서 쟀다
 * (fixtures/capture의 태블릿·폴드. 폰의 화면비는 그것을 옮긴 그림).
 */
object PanelPlace {
    /** 위에서부터: 턴·목표·체력 줄의 끝, 이벤트 제목 띠의 끝 */
    private const val HUD_END = 0.27f
    private const val TITLE_END = 0.41f

    /** 게임 영역 가운데에서 위로: 선택지가 셋일 때 첫 선택지. 스탯 줄은 이보다 늘 아래에 있다 */
    private const val CHOICE_UP = 0.115f

    /** 화면 오른쪽 끝에 붙는 서포트 얼굴 줄의 폭 */
    private const val FACES = 0.19f

    /** 옆에 둘 때의 높이. 아래의 단추 줄까지 가지 않는다 */
    private const val SIDE_H = 1.1f

    private const val WIDTH = 0.86f
    private const val MAX_W_DP = 420
    private const val GAP_DP = 8

    /**
     * 기둥 옆이 최소 폭보다 넓으면(가로로 둔 태블릿) 오른쪽 빈 배경에, 아니면 가운데의 제목 띠와 선택지 사이에 낮게 둔다.
     * 그 사이가 최소 높이보다 좁으면(16:9) 선택지 대신 제목 띠를 덮는다.
     */
    fun first(screenW: Int, screenH: Int, i: Insets, dp: (Int) -> Int): Box {
        val w = screenW - i.left - i.right
        val minW = dp(PanelWindow.MIN_W_DP)
        val minH = dp(PanelWindow.MIN_H_DP)
        val gap = dp(GAP_DP)
        val u = min(w.toFloat(), (screenH - i.top) * 9 / 16f)
        val sideW = ((w - u) / 2 - u * FACES).toInt() - 2 * gap
        val box = if (sideW >= minW) {
            val x = i.left + ((w + u) / 2).roundToInt() + gap
            Box(x, i.top + (u * HUD_END).roundToInt(), min(sideW, dp(MAX_W_DP)), max(minH, (u * SIDE_H).roundToInt()))
        } else {
            val bottom = ((i.top + screenH - i.bottom) / 2f - u * CHOICE_UP).roundToInt()
            val top = min(i.top + (u * TITLE_END).roundToInt(), bottom - minH)
            val pw = max(minW, min((w * WIDTH).roundToInt(), dp(MAX_W_DP)))
            Box(i.left + (w - pw) / 2, top, pw, bottom - top)
        }
        return OverlayGeometry.inset(box, screenW, screenH, i)
    }
}
