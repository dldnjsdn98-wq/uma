package kr.gongbang.uma.capture

import kr.gongbang.uma.capture.OverlayOcclusion.Box
import kotlin.math.roundToInt

/** 마지막으로 보낸 프레임이 화면의 어디였는지(안드로이드 API 없음). JS가 준 0~1 좌표를 화면 px로 되돌릴 때 쓴다 */
data class CaptureView(
    val screenW: Int,
    val screenH: Int,
    val frameW: Int,
    val frameH: Int,
    /** 게임 영역으로 자른 자리(원본 프레임 px). 안 잘랐으면 null */
    val crop: GameArea.Rect?,
) {
    /** 보낸 프레임 기준 0~1 사각형 → 화면 px. 화면과 겹치지 않으면 null */
    fun toScreen(x: Double, y: Double, w: Double, h: Double): Box? {
        val c = crop ?: GameArea.Rect(0, 0, frameW, frameH)
        fun sx(v: Double) = ((c.x + v * c.w) * screenW / frameW).roundToInt().coerceIn(0, screenW)
        fun sy(v: Double) = ((c.y + v * c.h) * screenH / frameH).roundToInt().coerceIn(0, screenH)
        val x0 = sx(x)
        val y0 = sy(y)
        val x1 = sx(x + w)
        val y1 = sy(y + h)
        if (x1 <= x0 || y1 <= y0) return null
        return Box(x0, y0, x1 - x0, y1 - y0)
    }
}
