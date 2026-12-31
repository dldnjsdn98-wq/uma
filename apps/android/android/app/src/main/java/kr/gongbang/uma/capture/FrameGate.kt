package kr.gongbang.uma.capture

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * 프레임 거르기(안드로이드 프로세스 안에서, 인코딩 전에). T04 샘플러와 같은 기준이다:
 *  - 초당 fps장을 넘는 프레임은 보지도 않는다(tooSoon)
 *  - 16×16 회색조 서명의 평균 밝기 차가 threshold보다 작으면 건너뛴다
 *  - 그래도 keepAliveMs마다 한 장은 보낸다(인식기의 다수결 표)
 * 안드로이드 API를 쓰지 않아 JVM 단위 테스트로 확인한다.
 */
class FrameGate(fps: Double, private val threshold: Double, private val keepAliveMs: Long) {
    private val minIntervalMs: Long = (1000.0 / fps.coerceIn(0.2, 10.0)).toLong()
    private var lastLookedAt = Long.MIN_VALUE / 2
    private var lastSentAt = Long.MIN_VALUE / 2
    private var lastSig: IntArray? = null
    private var passUntil = Long.MIN_VALUE / 2

    /** 마지막으로 본 프레임이 비슷해서 걸러졌는지(보낸 것보다 새 그림이 있음) */
    var hasNewer = false
        private set

    /** 다음 프레임을 볼 수 있을 때까지 남은 시간(ms) */
    fun waitMs(now: Long): Long = (minIntervalMs - (now - lastLookedAt)).coerceIn(0, minIntervalMs)

    /** 이 시각 프레임은 아직 볼 때가 아니다 */
    fun tooSoon(now: Long): Boolean = now - lastLookedAt < minIntervalMs

    /**
     * 서명을 보고 보낼지 정한다. true면 보낸 것으로 기록한다.
     * sensitive: 작은 움직임(목록 한 줄)도 바뀐 것으로 본다. 테두리를 그린 동안 쓴다 — 어긋난 테두리를 늦지 않게 지우려고
     */
    fun offer(now: Long, sig: IntArray, sensitive: Boolean = false): Boolean {
        val limit = if (sensitive) min(threshold, SENSITIVE) else threshold
        lastLookedAt = now
        val prev = lastSig
        if (prev != null && !passing(now) && distance(prev, sig) < limit && now - lastSentAt < keepAliveMs) {
            hasNewer = true
            return false
        }
        hasNewer = false
        lastSig = sig
        lastSentAt = now
        return true
    }

    /** 지금은 보내면 안 되는 그림이다(버블을 끄는 중). 화면이 그대로 멈춰도 나중에 [keepAliveDue]가 다시 보게 남긴다 */
    fun skip(now: Long) {
        lastLookedAt = now
        hasNewer = true
    }

    /** ms 동안 비슷한 프레임도 보낸다(초당 장수 제한은 그대로). 시간이 지나면 저절로 원래대로 */
    fun passSimilar(now: Long, ms: Long) {
        passUntil = now + ms.coerceIn(0, MAX_PASS_MS)
    }

    fun passing(now: Long): Boolean = now < passUntil

    /** 마지막으로 보낸 뒤 keepAliveMs가 지났는지(화면이 멈춰 새 그림이 안 올 때 같은 프레임을 다시 보낸다) */
    fun keepAliveDue(now: Long): Boolean = lastSig != null && now - lastSentAt >= keepAliveMs

    fun markSent(now: Long) {
        lastSentAt = now
    }

    companion object {
        const val SIG = 16

        /** 비슷한 줄이 이어지는 목록을 한 줄 밀면 차이가 1.0쯤이다(T15가 합성 화면에서 잼) */
        const val SENSITIVE = 0.5

        /** passSimilar 한 번에 멈출 수 있는 최대 시간 */
        const val MAX_PASS_MS = 3000L

        /** ARGB 픽셀(Bitmap.getPixels) → 칸별 평균 밝기 서명 */
        fun signature(argb: IntArray, width: Int, height: Int, size: Int = SIG): IntArray {
            val out = IntArray(size * size)
            if (width <= 0 || height <= 0) return out
            val cw = width.toDouble() / size
            val ch = height.toDouble() / size
            val stepX = max(1, (cw / 4).toInt())
            val stepY = max(1, (ch / 4).toInt())
            for (gy in 0 until size) for (gx in 0 until size) {
                val x0 = (gx * cw).toInt()
                val y0 = (gy * ch).toInt()
                val x1 = max(x0 + 1, min(width, ((gx + 1) * cw).toInt()))
                val y1 = max(y0 + 1, min(height, ((gy + 1) * ch).toInt()))
                var s = 0.0
                var n = 0
                var y = y0
                while (y < y1) {
                    var x = x0
                    while (x < x1) {
                        val p = argb[y * width + x]
                        val r = (p shr 16) and 0xff
                        val g = (p shr 8) and 0xff
                        val b = p and 0xff
                        s += r * 0.299 + g * 0.587 + b * 0.114
                        n++
                        x += stepX
                    }
                    y += stepY
                }
                out[gy * size + gx] = if (n > 0) Math.round(s / n).toInt() else 0
            }
            return out
        }

        /**
         * 거의 단색 검정인지(평균 밝기 < 10, 표준편차 < 4). 게임이 캡처를 막으면(FLAG_SECURE) 프레임이 검게 온다.
         */
        fun isBlack(sig: IntArray): Boolean {
            if (sig.isEmpty()) return true
            var s = 0.0
            var s2 = 0.0
            for (v in sig) {
                s += v
                s2 += v.toDouble() * v
            }
            val mean = s / sig.size
            val std = Math.sqrt(max(0.0, s2 / sig.size - mean * mean))
            return mean < 10 && std < 4
        }

        /** 서명 차이: 칸별 밝기 차 평균(0~255) */
        fun distance(a: IntArray, b: IntArray): Double {
            if (a.size != b.size || a.isEmpty()) return 255.0
            var s = 0L
            for (i in a.indices) s += abs(a[i] - b[i])
            return s.toDouble() / a.size
        }

        /** 캡처 프레임 긴 변 상한(px): 넓은 화면에서 너무 커지지 않게(메모리·인코딩 시간) */
        const val MAX_LONG = 1920

        /** 넓은 화면(짧은 변/긴 변 > WIDE, 폴드 펼침 등)의 짧은 변 상한: 글자 판독용으로 1080까지 */
        const val WIDE_SHORT = 1080
        const val WIDE = 0.7

        /** 펼친 폴드처럼 정사각형에 가까운 화면인지(가로·세로 상관없음). 폰, 접은 폴드, 16:10 태블릿은 아니다 */
        fun isWide(width: Int, height: Int): Boolean =
            min(width, height).coerceAtLeast(1).toDouble() / max(width, height).coerceAtLeast(1) > WIDE

        /**
         * 캡처 크기: 짧은 변이 maxShort(폰 세로 = 화면 폭 720)가 되게 줄인다(늘리지 않음).
         * 넓은 화면은 게임이 높이 기준 배율에 UI를 좌우 가장자리에 붙이므로 글자가 작다 → 짧은 변 WIDE_SHORT까지 둔다.
         * 긴 변은 MAX_LONG을 넘지 않는다. 인코더를 위해 짝수로 맞춘다.
         */
        fun scaledSize(width: Int, height: Int, maxShort: Int): Pair<Int, Int> {
            fun even(v: Long) = max(2L, (v / 2) * 2).toInt()
            val short = min(width, height).coerceAtLeast(1).toDouble()
            val long = max(width, height).coerceAtLeast(1).toDouble()
            val target = if (isWide(width, height)) max(maxShort, WIDE_SHORT) else maxShort
            val scale = min(1.0, min(target / short, MAX_LONG / long))
            if (scale >= 1.0) return even(width.toLong()) to even(height.toLong())
            return even((width * scale).toLong()) to even((height * scale).toLong())
        }
    }
}
