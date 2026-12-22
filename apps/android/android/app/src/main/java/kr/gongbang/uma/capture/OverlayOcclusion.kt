package kr.gongbang.uma.capture

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * 프레임에 찍힌 우리 오버레이(버블·패널)를 판정에서 빼기 위한 계산. 안드로이드 API 없음(JVM 테스트).
 *  - 전체 화면 공유는 오버레이까지 찍고, 단일 앱 공유는 찍지 않는다. 그래서 패널이 열려 있을 때
 *    그 자리 위쪽 띠(패널 바탕색만 있는 곳)가 프레임에서 바탕색과 맞는지로 "찍힘"을 가린다.
 *  - 찍힌다고 확인되면 화면 좌표 사각형을 보낸 프레임 좌표로 바꿔 보낸다(파이프라인이 그 안 탐침을 뺀다).
 */
object OverlayOcclusion {
    /** 화면(디스플레이) 좌표 사각형 */
    data class Box(val x: Int, val y: Int, val w: Int, val h: Int)

    /** 바탕색 판정 허용 차(채널별)와 맞아야 하는 비율 */
    const val TOL = 28
    const val MATCH_SHARE = 0.7

    /**
     * 화면 좌표 → 보낸 프레임 좌표. 캡처 프레임은 화면 전체를 frameW×frameH로 줄인 것이고(전체 화면 공유),
     * 게임 영역으로 잘랐으면(crop, 캡처 프레임 좌표) 그만큼 옮긴 뒤 보낸 프레임(outW×outH) 안으로 자른다. 안 겹치면 null.
     */
    fun toFrame(
        b: Box,
        screenW: Int,
        screenH: Int,
        frameW: Int,
        frameH: Int,
        crop: GameArea.Rect?,
        outW: Int,
        outH: Int,
    ): GameArea.Rect? {
        if (screenW <= 0 || screenH <= 0) return null
        // 정수로 환산(내림·올림)해 반올림 오차가 없게
        fun down(v: Int, f: Int, sz: Int) = (v.toLong() * f / sz).toInt()
        fun up(v: Int, f: Int, sz: Int) = ((v.toLong() * f + sz - 1) / sz).toInt()
        val ox = crop?.x ?: 0
        val oy = crop?.y ?: 0
        val x0 = max(0, down(b.x, frameW, screenW) - ox)
        val y0 = max(0, down(b.y, frameH, screenH) - oy)
        val x1 = min(outW, up(b.x + b.w, frameW, screenW) - ox)
        val y1 = min(outH, up(b.y + b.h, frameH, screenH) - oy)
        if (x1 <= x0 || y1 <= y0) return null
        return GameArea.Rect(x0, y0, x1 - x0, y1 - y0)
    }

    /**
     * 패널이 프레임에 찍혔는지 볼 띠(캡처 프레임 좌표): 패널 위쪽 여백(손잡이 줄)의 왼쪽 부분 — 손잡이 막대(가운데)를
     * 피해 폭 5~35%, 높이는 위 여백(marginPx, 화면 px) 안쪽. 프레임 밖이면 null.
     */
    fun probeStrip(panel: Box, marginPx: Int, screenW: Int, screenH: Int, frameW: Int, frameH: Int): GameArea.Rect? {
        val strip = Box(
            panel.x + panel.w * 5 / 100,
            panel.y + max(1, marginPx / 4),
            max(1, panel.w * 30 / 100),
            max(1, marginPx / 2),
        )
        return toFrame(strip, screenW, screenH, frameW, frameH, null, frameW, frameH)
    }

    /** 표본 픽셀(ARGB)이 거의 모두 바탕색(color)과 맞는지 */
    fun matchesColor(px: IntArray, color: Int, tol: Int = TOL): Boolean {
        if (px.isEmpty()) return false
        val r = (color shr 16) and 0xff
        val g = (color shr 8) and 0xff
        val b = color and 0xff
        var n = 0
        for (p in px) {
            if (abs(((p shr 16) and 0xff) - r) <= tol &&
                abs(((p shr 8) and 0xff) - g) <= tol &&
                abs((p and 0xff) - b) <= tol
            ) {
                n++
            }
        }
        return n >= px.size * MATCH_SHARE
    }
}
