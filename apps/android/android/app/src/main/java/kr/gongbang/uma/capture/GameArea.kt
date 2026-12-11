package kr.gongbang.uma.capture

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * 폰 화면 프레임에서 실제 게임 영역 찾기(T19). 안드로이드 API 없음(JVM 단위 테스트).
 *
 * 가장자리부터 "띠"인 행·열을 걷어 낸다.
 *  - 어두운 띠(검은 레터박스·노치 쪽 여백·검은 내비게이션 바): 거의 전부 어두운 색이면 띠. 깊이 제한 25%.
 *  - 시스템 막대(상태 표시줄·내비게이션 바): 막대 두께 힌트(+30%) 안에서는 60% 이상이 어둡거나 한 색이면 띠
 *    (시계·아이콘·제스처 막대 줄 허용). 게임 머리줄을 잘못 자르지 않게 힌트 깊이까지만. 힌트가 없으면 어두운 띠만 걷는다.
 * 남은 영역이 너무 작으면(가로·세로 50% 미만) 자르지 않는다(로딩 중 검은 화면 등).
 */
object GameArea {
    data class Rect(val x: Int, val y: Int, val w: Int, val h: Int)

    /** 시스템 막대 두께 힌트(프레임 픽셀). 0이면 그쪽 색 띠는 걷지 않는다(어두운 띠는 걷는다) */
    data class Hints(val top: Int = 0, val bottom: Int = 0, val left: Int = 0, val right: Int = 0)

    private const val DARK = 40
    private const val TOL = 24
    private const val LOOSE = 0.6
    private const val DARK_SHARE = 0.97
    private const val MAX_DARK_DEPTH = 0.25
    private const val MIN_KEEP = 0.5

    private fun lum(p: Int): Int {
        val r = (p shr 16) and 0xff
        val g = (p shr 8) and 0xff
        val b = p and 0xff
        return (r * 299 + g * 587 + b * 114) / 1000
    }

    private fun near(a: Int, b: Int): Boolean =
        abs(((a shr 16) and 0xff) - ((b shr 16) and 0xff)) <= TOL &&
            abs(((a shr 8) and 0xff) - ((b shr 8) and 0xff)) <= TOL &&
            abs((a and 0xff) - (b and 0xff)) <= TOL

    /** 줄(행 또는 열) 하나의 성질: 어두운 비율, 가장 흔한 색과 그 비율 */
    private class Line(val darkShare: Double, val base: Int, val baseShare: Double)

    private fun line(px: IntArray, w: Int, start: Int, step: Int, n: Int): Line {
        var dark = 0
        // 가장 흔한 색: 몇 개 표본 중 가장 많은 이웃을 가진 색
        val samples = IntArray(9) { px[start + step * ((n - 1) * it / 8)] }
        var base = samples[0]
        var bestCount = -1
        for (s in samples) {
            var c = 0
            for (t in samples) if (near(s, t)) c++
            if (c > bestCount) {
                bestCount = c
                base = s
            }
        }
        var same = 0
        for (i in 0 until n) {
            val p = px[start + step * i]
            if (lum(p) < DARK) dark++
            if (near(p, base)) same++
        }
        return Line(dark.toDouble() / n, base, same.toDouble() / n)
    }

    /**
     * 한 가장자리에서 걷어 낼 깊이. lineAt(i) = 가장자리에서 i번째 줄, hint = 그쪽 시스템 막대 두께.
     *  - 힌트 깊이(+30%) 안: 60% 이상이 어둡거나 한 색이면 띠(상태 표시줄 시계·아이콘, 제스처 막대 줄도 넘어간다)
     *  - 그 밖: 거의 전부(97%) 어두운 줄만 띠(레터박스), 최대 25%
     */
    /** 한 가장자리에서 걷어 낸 줄 수와 그 이유(진단용): 검은 띠 규칙 줄 수, 시스템 막대 규칙 줄 수 */
    data class Edge(val depth: Int, val darkRows: Int, val barRows: Int)

    private fun depth(count: Int, lineAt: (Int) -> Line, hint: Int): Edge {
        val darkLimit = (count * MAX_DARK_DEPTH).toInt()
        val hintLimit = (hint * 1.3).toInt()
        var i = 0
        var dark = 0
        var bar = 0
        var bandBase: Int? = null
        while (i < count / 2) {
            val l = lineAt(i)
            if (l.darkShare >= DARK_SHARE && i < darkLimit) {
                i++
                dark++
                continue
            }
            if (i < hintLimit) {
                val darkish = l.darkShare >= LOOSE
                val solid = l.baseShare >= LOOSE && (bandBase == null || near(bandBase, l.base))
                if (darkish || solid) {
                    if (!darkish && bandBase == null) bandBase = l.base
                    i++
                    bar++
                    continue
                }
            }
            break
        }
        return Edge(i, dark, bar)
    }

    /** 찾은 영역과 가장자리별 이유(진단용). cropped=false면 자르지 않았다(edges는 참고값) */
    data class Explained(val rect: Rect, val top: Edge, val bottom: Edge, val left: Edge, val right: Edge, val cropped: Boolean)

    /**
     * 진단 문구: 자른 가장자리마다 "위 40(검정 10·막대 30)". 프레임 크기가 다르면 scale로 원본 줄 수로 환산해 넣는다.
     * 막대 = 시스템 막대 두께 힌트 안에서 걷은 줄(상태 표시줄·내비 바로 본 것), 검정 = 거의 검은 줄(레터박스).
     */
    fun note(e: Explained, scale: Double = 1.0): String {
        if (!e.cropped) return "자르지 않음"
        fun one(name: String, g: Edge): String? {
            if (g.depth == 0) return null
            val parts = listOfNotNull(
                if (g.darkRows > 0) "검정 ${(g.darkRows * scale).toInt()}" else null,
                if (g.barRows > 0) "막대 ${(g.barRows * scale).toInt()}" else null,
            )
            return "$name ${(g.depth * scale).toInt()}(${parts.joinToString("·")})"
        }
        return listOfNotNull(one("위", e.top), one("아래", e.bottom), one("왼쪽", e.left), one("오른쪽", e.right))
            .ifEmpty { listOf("가장자리 띠 없음") }
            .joinToString(" ")
    }

    /** ARGB 픽셀(w×h)에서 게임 영역 */
    fun detect(px: IntArray, w: Int, h: Int, hints: Hints = Hints()): Rect = explain(px, w, h, hints).rect

    fun explain(px: IntArray, w: Int, h: Int, hints: Hints = Hints()): Explained {
        val full = Rect(0, 0, w, h)
        val none = Edge(0, 0, 0)
        if (w < 8 || h < 8) return Explained(full, none, none, none, none, false)
        val top = depth(h, { line(px, w, it * w, 1, w) }, hints.top)
        val bottom = depth(h, { line(px, w, (h - 1 - it) * w, 1, w) }, hints.bottom)
        val inner = max(1, h - top.depth - bottom.depth)
        val left = depth(w, { line(px, w, top.depth * w + it, w, inner) }, hints.left)
        val right = depth(w, { line(px, w, top.depth * w + (w - 1 - it), w, inner) }, hints.right)
        val r = Rect(left.depth, top.depth, w - left.depth - right.depth, h - top.depth - bottom.depth)
        val keep = !(r.w <= w * MIN_KEEP || r.h <= h * MIN_KEEP) &&
            // 남은 가운데도 거의 검으면(로딩·암전) 자를 근거가 없다
            line(px, w, (r.y + r.h / 2) * w + r.x, 1, r.w).darkShare < DARK_SHARE
        return Explained(if (keep) r else full, top, bottom, left, right, keep)
    }

    /** 사각형을 다른 해상도로(축소 프레임에서 찾은 값을 원본에) */
    fun scale(r: Rect, fromW: Int, fromH: Int, toW: Int, toH: Int): Rect {
        val x0 = r.x * toW / fromW
        val y0 = r.y * toH / fromH
        val x1 = min(toW, ((r.x + r.w) * toW + fromW - 1) / fromW)
        val y1 = min(toH, ((r.y + r.h) * toH + fromH - 1) / fromH)
        return Rect(x0, y0, max(1, x1 - x0), max(1, y1 - y0))
    }

    /**
     * 프레임마다 흔들리지 않게: 같은 값(±tol)이 need번 이어지면 그 값으로 고정한다. 고정한 뒤에는 reset() 전까지 그대로.
     * 고정 전에는 자르지 않는다(null).
     */
    class Stabilizer(private val need: Int = 3, private val tol: Int = 2) {
        private var candidate: Rect? = null
        private var streak = 0
        var fixed: Rect? = null
            private set

        fun offer(r: Rect): Rect? {
            fixed?.let { return it }
            val c = candidate
            if (c != null && close(c, r)) streak++ else {
                candidate = r
                streak = 1
            }
            if (streak >= need) fixed = candidate
            return fixed
        }

        fun reset() {
            candidate = null
            streak = 0
            fixed = null
        }

        private fun close(a: Rect, b: Rect) =
            abs(a.x - b.x) <= tol && abs(a.y - b.y) <= tol && abs(a.w - b.w) <= tol && abs(a.h - b.h) <= tol
    }
}
