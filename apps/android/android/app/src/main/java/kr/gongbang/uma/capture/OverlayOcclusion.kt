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
    fun probeStrip(panel: Box, marginPx: Int, screenW: Int, screenH: Int, frameW: Int, frameH: Int): GameArea.Rect? =
        toFrame(strip(panel, marginPx), screenW, screenH, frameW, frameH, null, frameW, frameH)

    private fun strip(panel: Box, marginPx: Int) = Box(
        panel.x + panel.w * 5 / 100,
        panel.y + max(1, marginPx / 4),
        max(1, panel.w * 30 / 100),
        max(1, marginPx / 2),
    )

    /**
     * 버블이 판정할 띠나 그 바로 바깥(뒤의 색을 읽는 곳)을 덮는지. 버블은 패널보다 위에 있어, 덮은 채로 보면 찍힌 패널을
     * 찍히지 않은 것으로 잘못 정한다. 덮였으면 앞서 내린 판정을 그대로 둔다.
     */
    fun probeCovered(panel: Box, marginPx: Int, bubble: Box?): Boolean {
        if (bubble == null) return false
        val s = strip(panel, marginPx)
        val pad = marginPx / 3
        // 바깥 색은 패널 왼쪽 바로 옆과 위쪽 바로 위에서 읽는다
        val left = panel.x - pad
        val top = panel.y - pad
        return bubble.x < s.x + s.w && left < bubble.x + bubble.w && bubble.y < s.y + s.h && top < bubble.y + bubble.h
    }

    /** 이보다 진하면 뒤의 게임 색이 거의 비치지 않아(TOL 안) 바탕색만으로 판정한다 */
    private const val SOLID = 0.9f

    /** 옅은 패널: 찍혔을 때와 아닐 때의 색이 이만큼은 달라야 판정에 쓴다 */
    private const val MIN_CONTRAST = 40
    private const val MIN_INFORMATIVE = 0.3

    /**
     * 패널이 프레임에 찍혔는지. 알 수 없으면 null(앞서 내린 판정을 그대로 둔다 — 공유 방식은 캡처 도중에 바뀌지 않는다).
     *  - strip: 패널 위 여백 띠의 픽셀(가로 w). alpha: 창 불투명도 × 패널 투명도
     *  - 옅은 패널은 뒤의 게임 색이 비친다. 패널 바로 바깥의 색(above: 띠 위쪽 한 줄, 없으면 side: 띠 옆 한 열)을 뒤의 색으로
     *    어림해, 찍혔을 때의 색(바탕색과 섞인 색)과 찍히지 않았을 때의 색(바깥 색 그대로) 중 어느 쪽에 가까운지 센다.
     */
    fun captured(strip: IntArray, w: Int, above: IntArray?, side: IntArray?, color: Int, alpha: Float): Boolean? {
        if (strip.isEmpty()) return null
        if (alpha >= SOLID) return matchesColor(strip, color)
        if (above == null && side == null) return null
        var informative = 0
        var yes = 0
        for (i in strip.indices) {
            val bg = if (above != null) above[i % w] else side!![i / w]
            if (alpha * distance(color, bg) < MIN_CONTRAST) continue
            informative++
            val mixed = mix(color, bg, alpha)
            if (distance(strip[i], mixed) < distance(strip[i], bg)) yes++
        }
        if (informative < strip.size * MIN_INFORMATIVE) return null
        return when {
            yes >= informative * MATCH_SHARE -> true
            yes <= informative * (1 - MATCH_SHARE) -> false
            else -> null
        }
    }

    /** 가장 많이 다른 채널의 차 */
    private fun distance(a: Int, b: Int): Int =
        maxOf(abs((a shr 16 and 0xff) - (b shr 16 and 0xff)), abs((a shr 8 and 0xff) - (b shr 8 and 0xff)), abs((a and 0xff) - (b and 0xff)))

    private fun mix(top: Int, under: Int, alpha: Float): Int {
        fun ch(s: Int) = ((top shr s and 0xff) * alpha + (under shr s and 0xff) * (1 - alpha)).toInt() shl s
        return ch(16) or ch(8) or ch(0)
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
