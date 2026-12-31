package kr.gongbang.uma.capture

import kotlin.math.abs
import kotlin.math.min

/**
 * 회전 뒤 시스템이 화면을 옛 프레임 크기 기준으로 그려 보내는 상태(D109)를 알아보고, 몇 번까지 다시 맞출지 정한다.
 * 안드로이드 API를 쓰지 않는다(JVM 단위 테스트). 캡처 스레드에서만 쓴다.
 *
 * 예: 1148×720에서 720×1148로 바뀌었는데 세로 화면이 1148×720에 맞춘 자리(x=348, 451×720)에 그대로 그려지면,
 * 오른쪽이 잘린 372×720만 보이고 왼쪽과 아래가 검다. 제대로 맞춘 그림은 늘 가운데에 오므로 정상적인 띠와 겹치지 않는다.
 */
internal class RotationFit {
    private var from: Pair<Int, Int>? = null
    private var until = 0L
    private var tries = 0

    /** 마지막으로 본 그림이 어긋났는지 */
    private var stale = false

    /** 프레임 크기가 바뀌었다. from = 바뀌기 전 크기 */
    fun resized(now: Long, from: Pair<Int, Int>) {
        this.from = from
        until = now + WATCH_MS
        tries = 0
        stale = false
    }

    /** 지금 살펴볼 옛 크기. 회전한 지 오래됐거나 다 해 봤으면 null */
    fun watching(now: Long): Pair<Int, Int>? = from?.takeIf { stale || now < until }

    /** 그림 한 장을 본 결과를 적는다. 이 그림으로 게임 영역을 정하면 안 되면 true */
    fun seen(isStale: Boolean): Boolean {
        stale = isStale
        return isStale
    }

    /** 다시 맞출 차례면 몇 번째인지(1부터), 아니면 0. 다 해 봐도 그대로면 더 하지 않고 평소처럼 다룬다 */
    fun nextTry(): Int {
        if (!stale) return 0
        if (tries >= MAX_TRIES) {
            from = null
            stale = false
            return 0
        }
        return ++tries
    }

    companion object {
        /** 회전 뒤 살펴보는 시간 */
        const val WATCH_MS = 10_000L
        const val MAX_TRIES = 3

        private const val DARK = 16

        /** 옛 자리 밖이 이만큼 검어야 한다 */
        private const val OUTSIDE_DARK = 0.97

        /** 옛 자리 안이 이보다 검으면(로딩·암전) 판단하지 않는다 */
        private const val INSIDE_DARK = 0.9

        /** 옛 자리 밖이 이보다 좁으면 정상적인 띠와 구별하지 못한다 */
        private const val MIN_OUTSIDE = 0.15

        /** 화면을 옛 프레임 크기에 가운데로 맞췄을 때, 지금 프레임(w×h)에 보이는 자리 */
        fun staleRect(screen: Pair<Int, Int>, from: Pair<Int, Int>, w: Int, h: Int): GameArea.Rect? {
            val (sw, sh) = screen
            val (fw, fh) = from
            if (sw <= 0 || sh <= 0) return null
            val k = min(fw.toDouble() / sw, fh.toDouble() / sh)
            val cw = sw * k
            val ch = sh * k
            val x0 = ((fw - cw) / 2).toInt().coerceIn(0, w)
            val y0 = ((fh - ch) / 2).toInt().coerceIn(0, h)
            val x1 = ((fw + cw) / 2).toInt().coerceIn(0, w)
            val y1 = ((fh + ch) / 2).toInt().coerceIn(0, h)
            if (x1 <= x0 || y1 <= y0) return null
            // 가운데에 있으면 제대로 맞춘 그림과 같다
            if (abs(x0 - (w - x1)) <= w * 0.05 && abs(y0 - (h - y1)) <= h * 0.05) return null
            return GameArea.Rect(x0, y0, x1 - x0, y1 - y0)
        }

        /** px(w×h, 줄인 그림)에서 r 밖은 검고 안에는 그림이 있는지 */
        fun isStale(px: IntArray, w: Int, h: Int, r: GameArea.Rect): Boolean {
            var inside = 0
            var insideDark = 0
            var outside = 0
            var outsideDark = 0
            for (y in 0 until h) for (x in 0 until w) {
                // 경계 두 칸은 반올림으로 섞일 수 있어 보지 않는다
                val dx = if (x < r.x) r.x - x else x - (r.x + r.w - 1)
                val dy = if (y < r.y) r.y - y else y - (r.y + r.h - 1)
                val d = maxOf(dx, dy)
                if (d in -1..2) continue
                val p = px[y * w + x]
                val lum = (((p shr 16) and 0xff) * 299 + ((p shr 8) and 0xff) * 587 + (p and 0xff) * 114) / 1000
                val dark = lum < DARK
                if (d > 0) {
                    outside++
                    if (dark) outsideDark++
                } else {
                    inside++
                    if (dark) insideDark++
                }
            }
            return inside > 0 &&
                outside >= w * h * MIN_OUTSIDE &&
                outsideDark >= outside * OUTSIDE_DARK &&
                insideDark < inside * INSIDE_DARK
        }
    }
}
