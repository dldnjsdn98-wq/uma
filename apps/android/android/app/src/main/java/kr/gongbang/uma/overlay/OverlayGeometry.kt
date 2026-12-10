package kr.gongbang.uma.overlay

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 버블·패널 위치와 크기 계산(안드로이드 API 없음, JVM 단위 테스트).
 * 위치는 화면 크기에 대한 비율로 기억해 회전·해상도 변경 뒤에도 같은 자리 근처에 둔다.
 */
object OverlayGeometry {
    data class Box(val x: Int, val y: Int, val w: Int, val h: Int)

    /** 화면 안으로 맞춘다(크기가 화면보다 크면 줄인다) */
    fun clamp(b: Box, screenW: Int, screenH: Int): Box {
        val w = min(b.w, screenW).coerceAtLeast(1)
        val h = min(b.h, screenH).coerceAtLeast(1)
        return Box(b.x.coerceIn(0, max(0, screenW - w)), b.y.coerceIn(0, max(0, screenH - h)), w, h)
    }

    /** 왼쪽 위 모서리 비율(0~1) → 픽셀. 비율은 움직일 수 있는 범위 기준이다 */
    fun fromFraction(fx: Float, fy: Float, w: Int, h: Int, screenW: Int, screenH: Int): Box =
        clamp(
            Box(
                (fx.coerceIn(0f, 1f) * max(0, screenW - w)).roundToInt(),
                (fy.coerceIn(0f, 1f) * max(0, screenH - h)).roundToInt(),
                w,
                h,
            ),
            screenW,
            screenH,
        )

    fun toFraction(b: Box, screenW: Int, screenH: Int): Pair<Float, Float> {
        val rx = max(0, screenW - b.w)
        val ry = max(0, screenH - b.h)
        return (if (rx == 0) 0f else b.x.toFloat() / rx) to (if (ry == 0) 0f else b.y.toFloat() / ry)
    }

    /** 버블을 놓으면 가까운 좌우 가장자리로 붙인다 */
    fun snapToEdge(b: Box, screenW: Int, screenH: Int): Box {
        val c = clamp(b, screenW, screenH)
        val left = c.x + c.w / 2 < screenW / 2
        return c.copy(x = if (left) 0 else screenW - c.w)
    }

    /** 패널 크기(화면 비율, 0.3~1)를 픽셀로. 최소 크기를 지킨다 */
    fun panelSize(fw: Float, fh: Float, screenW: Int, screenH: Int, minPx: Int): Pair<Int, Int> {
        val w = (fw.coerceIn(0.3f, 1f) * screenW).roundToInt().coerceIn(min(minPx, screenW), screenW)
        val h = (fh.coerceIn(0.2f, 1f) * screenH).roundToInt().coerceIn(min(minPx, screenH), screenH)
        return w to h
    }

    /** 탭과 끌기를 가른다 */
    fun isTap(dx: Float, dy: Float, slop: Float): Boolean = dx * dx + dy * dy <= slop * slop
}
