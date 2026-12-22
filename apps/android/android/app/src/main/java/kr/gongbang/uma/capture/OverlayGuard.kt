package kr.gongbang.uma.capture

import kotlin.math.abs

/**
 * 게임 위에 잠깐 뜨는 시스템 표시(내려온 상태 표시줄·헤즈업 알림·메신저 알림)가 판정 지점을 가리면
 * 그 프레임은 보내지 않고 다음 프레임을 기다린다.
 *
 * 기준: 마지막으로 보낸 프레임과 비교해 **위쪽 띠(BAND)만** 바뀌고 아래는 그대로면 알림으로 본다.
 *  - 위쪽 띠가 다시 바뀌면(알림이 사라짐) 그 프레임부터 보낸다.
 *  - 아래까지 바뀌면 화면이 바뀐 것이라 보낸다(알림 아래에서 화면이 바뀐 경우 포함).
 *  - maxHoldMs가 지나도 그대로면 게임 자체가 바뀐 것으로 보고 받아들인다(최악의 경우 그만큼 늦을 뿐).
 * 입력은 게임 영역을 COLS×ROWS로 줄인 밝기 격자. 안드로이드 API를 쓰지 않아 JVM 단위 테스트로 확인한다.
 */
class OverlayGuard(private val maxHoldMs: Long = 6000) {
    private var base: IntArray? = null
    private var holdSince: Long? = null

    /** 지금 알림 때문에 기다리는 중인지(진단용) */
    val holding: Boolean get() = holdSince != null

    /** true면 보낸다(그리고 기준으로 삼는다), false면 이 프레임은 버린다 */
    fun offer(now: Long, grid: IntArray): Boolean {
        val prev = base
        if (prev == null || prev.size != grid.size) return accept(grid)
        val changed = (0 until ROWS).map { rowDiff(prev, grid, it) > ROW_HI }
        val band = changed.take(BAND).count { it }
        val below = changed.drop(BAND).count { it }
        val overlay = band > 0 && below == 0
        if (!overlay) return accept(grid)
        val since = holdSince
        if (since == null) {
            holdSince = now
            return false
        }
        // 기다리는 동안 위쪽이 기준과 또 달라졌다 = 보통은 같은 알림. 오래 가면 받아들인다
        return if (now - since >= maxHoldMs) accept(grid) else false
    }

    fun reset() {
        base = null
        holdSince = null
    }

    private fun accept(grid: IntArray): Boolean {
        base = grid
        holdSince = null
        return true
    }

    companion object {
        const val COLS = 16
        const val ROWS = 40

        /** 위쪽 띠 줄 수(게임 높이의 20%): 상태 표시줄 + 헤즈업 알림 한 장 */
        const val BAND = 8

        /** 한 줄이 바뀌었다고 볼 칸 평균 밝기 차(0~255). 시계 숫자 바뀜 정도는 넘지 않는다 */
        const val ROW_HI = 10.0

        fun rowDiff(a: IntArray, b: IntArray, row: Int): Double {
            var s = 0
            for (c in 0 until COLS) s += abs(a[row * COLS + c] - b[row * COLS + c])
            return s.toDouble() / COLS
        }

        /** ARGB(COLS×ROWS로 줄인 그림) → 밝기 격자 */
        fun grid(argb: IntArray): IntArray = IntArray(argb.size) { i ->
            val p = argb[i]
            (((p shr 16) and 0xff) * 299 + ((p shr 8) and 0xff) * 587 + (p and 0xff) * 114) / 1000
        }
    }
}
