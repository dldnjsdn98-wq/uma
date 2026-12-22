package kr.gongbang.uma.capture

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * 폰 화면 프레임에서 실제 게임 영역 찾기(T19). 안드로이드 API 없음(JVM 단위 테스트).
 *
 * 가장자리부터 "띠"인 행·열을 걷어 낸다.
 *  - 검은 띠(레터박스·노치 쪽 여백·검은 내비게이션 바): 거의 전부 순검정이면 띠. 깊이 제한 25%.
 *  - 시스템 막대(상태 표시줄·내비게이션 바): 막대 두께 힌트(+30%) 안에서는 60% 이상이 검으면 띠
 *    (시계·아이콘·제스처 막대 줄 허용). 밝은 단색 막대는 게임 헤더 띠와 구별이 안 돼 걷지 않는다
 *    (실기기 폴드: 전체 화면 게임의 헤더를 상태 표시줄로 오인해 위를 16~92px 잘랐다, fixtures/capture/fold).
 * 남은 영역이 너무 작으면(가로·세로 50% 미만) 자르지 않는다(로딩 중 검은 화면 등).
 */
object GameArea {
    data class Rect(val x: Int, val y: Int, val w: Int, val h: Int)

    /** 시스템 막대 두께 힌트(프레임 픽셀). 0이면 그쪽 색 띠는 걷지 않는다(어두운 띠는 걷는다) */
    data class Hints(val top: Int = 0, val bottom: Int = 0, val left: Int = 0, val right: Int = 0)

    // 레터박스·검은 막대는 거의 순검정(JPEG에서도 16 미만). 어두워진 게임 장면(밝기 25~35)은 넘지 않는다
    private const val DARK = 16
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
     *  - 힌트 깊이(+30%) 안: 60% 이상이 검으면 띠(검은 상태 표시줄의 시계·아이콘, 제스처 막대 줄도 넘어간다). 단색 띠는 게임 헤더와 구별이 안 돼 보지 않는다
     *  - 그 밖: 거의 전부(97%) 어두운 줄만 띠(레터박스), 최대 25%
     */
    /**
     * 한 가장자리에서 걷어 낸 줄 수와 그 이유(진단용): 검은 띠 규칙 줄 수, 시스템 막대 규칙 줄 수.
     * kept = 위 상태 표시줄 두께 안의 검은 띠라 자르지 않고 남긴 줄 수(depth는 0).
     */
    data class Edge(val depth: Int, val darkRows: Int, val barRows: Int, val kept: Int = 0)

    /**
     * 위 가장자리: 검은 띠가 상태 표시줄 두께 힌트(+30%) 안에서 끝나면 자르지 않고 남긴다.
     * 전체 화면 공유(MediaProjection)는 상태 표시줄·컷아웃 자리를 순검정으로 칠해 보내는데, 게임은 아래로
     * 밀린 게 아니라 그 자리가 가려진 것이다(프레임 높이가 단일 앱 공유와 같다). 자르면 비율이 바뀌어 세로
     * 기준점이 밀린다(실기기 OnePlus 태블릿: 위 32 → 영역 비율 0.626 → 0.645, 제목 띠 탐침 빗나감).
     * 그 자리를 뺀 영역은 안전 영역 후보(safeArea)로 따로 보내 파이프라인이 판정 점수로 고른다.
     * 힌트보다 두꺼운 검은 띠(진짜 레터박스)는 그대로 자른다.
     */
    fun keepMaskedTop(e: Edge, hint: Int): Edge =
        if (hint > 0 && e.depth in 1..(hint * 1.3).toInt()) Edge(0, 0, 0, kept = e.depth) else e

    private fun depth(count: Int, lineAt: (Int) -> Line, hint: Int): Edge {
        val darkLimit = (count * MAX_DARK_DEPTH).toInt()
        val hintLimit = (hint * 1.3).toInt()
        var i = 0
        var dark = 0
        var bar = 0
        while (i < count / 2) {
            val l = lineAt(i)
            if (l.darkShare >= DARK_SHARE && i < darkLimit) {
                i++
                dark++
                continue
            }
            if (i < hintLimit) {
                // 힌트 두께 안에서는 어두운 줄(반투명 검정 막대)만 막대로 본다. 단색 띠는 게임 헤더와 구별이 안 돼
                // 자르지 않는다(실기기 폴드 프레임: 전체 화면 게임의 헤더 띠를 상태 표시줄로 오인해 위를 16~92px 잘랐다)
                if (l.darkShare >= LOOSE) {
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
    data class Explained(
        val rect: Rect,
        val top: Edge,
        val bottom: Edge,
        val left: Edge,
        val right: Edge,
        val cropped: Boolean,
        /** 넓은 화면에서 찾은 가운데 세로 기둥(배경 아트로 채운 필러박스). 자르지 않고 영역 후보로 낸다 */
        val pillar: Pillar? = null,
    )

    /** 가운데 기둥: x·폭과 경계를 그림에서 찾아 보정했는지 */
    data class Pillar(val x: Int, val w: Int, val refined: Boolean)

    /** 이보다 넓은 화면(폭/높이)은 게임이 세로 UI를 가운데 두고 좌우를 배경 아트로 채운다고 본다(폴드 펼침·태블릿) */
    const val WIDE = 0.7
    /** 가운데 기둥 비율(폭/높이). 게임 세로 UI 기준 9:16 */
    const val PILLAR_ASPECT = 9.0 / 16.0
    private const val EDGE_MIN = 24

    /**
     * 가운데 세로 기둥 찾기: 높이 기준 9:16 폭을 가운데 두고, 기둥 경계(배경 아트 ↔ UI 패널)에서 생기는
     * 세로 경계선(열 사이 밝기 차의 합이 큰 곳)을 예상 위치 ±15% 안에서 찾아 x를 보정한다.
     * 양쪽 경계가 예상 폭 ±8% 안에서 맞으면 보정값, 아니면 가운데 정렬값.
     */
    fun pillar(px: IntArray, w: Int, area: Rect): Pillar {
        val pw = (area.h * PILLAR_ASPECT).toInt().coerceIn(1, area.w)
        val cx = area.x + (area.w - pw) / 2
        val win = (pw * 0.15).toInt().coerceAtLeast(2)
        // 열 경계 세기: x열과 x-1열의 밝기 차를 몇 줄 걸러 더한다
        fun edge(x: Int): Long {
            if (x <= area.x || x >= area.x + area.w) return 0
            var e = 0L
            var y = area.y
            val step = max(1, area.h / 120)
            while (y < area.y + area.h) {
                e += abs(lum(px[y * w + x]) - lum(px[y * w + x - 1]))
                y += step
            }
            return e
        }
        fun best(center: Int): Pair<Int, Long> {
            var bx = center
            var be = -1L
            for (x in center - win..center + win) {
                val e = edge(x)
                if (e > be) {
                    be = e
                    bx = x
                }
            }
            return bx to be
        }
        val (l, le) = best(cx)
        val (r, re) = best(cx + pw)
        val width = r - l
        // 경계라고 할 만큼 뚜렷해야 한다: 줄마다 평균 밝기 차 ≥ EDGE_MIN
        val rows = (area.h + max(1, area.h / 120) - 1) / max(1, area.h / 120)
        val strong = le >= EDGE_MIN * rows && re >= EDGE_MIN * rows
        return if (strong && abs(width - pw) <= pw * 0.08) Pillar(l, width, true) else Pillar(cx, pw, false)
    }

    /**
     * 진단 문구: 자른 가장자리마다 "위 40(검정 10·막대 30)". 프레임 크기가 다르면 scale로 원본 줄 수로 환산해 넣는다.
     * 막대 = 시스템 막대 두께 힌트 안에서 걷은 줄(상태 표시줄·내비 바로 본 것), 검정 = 거의 검은 줄(레터박스).
     */
    fun note(e: Explained, scale: Double = 1.0): String {
        val kept = listOf("위" to e.top, "아래" to e.bottom, "왼쪽" to e.left, "오른쪽" to e.right)
            .filter { it.second.kept > 0 }
            .map { (name, g) -> "$name ${(g.kept * scale).toInt()}(검정 막대 ${(g.kept * scale).toInt()}, 남김)" }
        if (!e.cropped && e.pillar == null) return (listOf("자르지 않음") + kept).joinToString(" ")
        val pillar = e.pillar?.let {
            "기둥 ${(it.x * scale).toInt()}+${(it.w * scale).toInt()}(${if (it.refined) "경계 보정" else "가운데"})"
        }
        fun one(name: String, g: Edge): String? {
            if (g.depth == 0) return null
            val parts = listOfNotNull(
                if (g.darkRows > 0) "검정 ${(g.darkRows * scale).toInt()}" else null,
                if (g.barRows > 0) "막대 ${(g.barRows * scale).toInt()}" else null,
            )
            return "$name ${(g.depth * scale).toInt()}(${parts.joinToString("·")})"
        }
        val edges = listOfNotNull(one("위", e.top), one("아래", e.bottom), one("왼쪽", e.left), one("오른쪽", e.right))
        return (
            edges.ifEmpty { if (pillar == null && kept.isEmpty()) listOf("가장자리 띠 없음") else emptyList() } +
                kept + listOfNotNull(pillar)
            ).joinToString(" ")
    }

    /** ARGB 픽셀(w×h)에서 게임 영역 */
    fun detect(px: IntArray, w: Int, h: Int, hints: Hints = Hints()): Rect = explain(px, w, h, hints).rect

    /** findPillar: 넓은 화면 가운데 9:16 기둥을 후보로 찾을지(기본 꺼짐 — 실제 게임은 기둥이 아니라 가장자리 붙임 배치) */
    fun explain(px: IntArray, w: Int, h: Int, hints: Hints = Hints(), findPillar: Boolean = false): Explained {
        val full = Rect(0, 0, w, h)
        val none = Edge(0, 0, 0)
        if (w < 8 || h < 8) return Explained(full, none, none, none, none, false)
        val top = keepMaskedTop(depth(h, { line(px, w, it * w, 1, w) }, hints.top), hints.top)
        val bottom = depth(h, { line(px, w, (h - 1 - it) * w, 1, w) }, hints.bottom)
        val inner = max(1, h - top.depth - bottom.depth)
        val left = depth(w, { line(px, w, top.depth * w + it, w, inner) }, hints.left)
        val right = depth(w, { line(px, w, top.depth * w + (w - 1 - it), w, inner) }, hints.right)
        val r = Rect(left.depth, top.depth, w - left.depth - right.depth, h - top.depth - bottom.depth)
        val keep = !(r.w <= w * MIN_KEEP || r.h <= h * MIN_KEEP) &&
            // 남은 가운데도 거의 검으면(로딩·암전) 자를 근거가 없다
            line(px, w, (r.y + r.h / 2) * w + r.x, 1, r.w).darkShare < DARK_SHARE
        val base = if (keep) r else full
        // 넓은 화면: 가운데 기둥은 자르지 않고 후보로만 낸다(파이프라인이 전체와 겨뤄 고른다, T04 areaCandidates)
        val p = if (findPillar && base.w.toDouble() / base.h > WIDE) pillar(px, w, base) else null
        return Explained(base, top, bottom, left, right, keep, p)
    }

    /**
     * 안전 영역 후보(보낸 프레임 좌표): 상태 표시줄·컷아웃 위 두께(원본 프레임 px)만큼 위를 뺀 영역.
     * 접은 화면 등에서 게임이 배경은 전체에 그리고 UI는 그 아래에 놓는다(자동 자르기로는 걷히지 않음).
     * 이미 그만큼 잘랐거나, 두께가 없거나 너무 크면(보낸 높이의 1/4 이상) null.
     */
    fun safeArea(topInset: Int, crop: Rect?, outW: Int, outH: Int): Rect? {
        val t = topInset - (crop?.y ?: 0)
        if (t <= 0 || outW <= 0 || t >= outH / 4) return null
        return Rect(0, t, outW, outH - t)
    }

    /**
     * 시스템 막대·컷아웃 두께(화면 픽셀) → 프레임 픽셀 힌트. 세로면 위·아래, 가로면 위·오른쪽에 내비게이션 바.
     * status는 상태 표시줄과 위쪽 컷아웃 중 큰 값
     */
    fun barHints(
        screenW: Int,
        screenH: Int,
        status: Int,
        nav: Int,
        cutoutLeft: Int,
        cutoutRight: Int,
        frameW: Int,
        frameH: Int,
    ): Hints {
        if (frameH <= 0) return Hints()
        val k = frameW.toDouble() / screenW.coerceAtLeast(1)
        val portrait = screenH >= screenW
        return Hints(
            top = (status * k).toInt(),
            bottom = if (portrait) (nav * k).toInt() else 0,
            left = (cutoutLeft * k).toInt(),
            right = ((if (portrait) cutoutRight else nav) * k).toInt(),
        )
    }

    /** 원본 프레임 좌표 사각형 → 보낸(crop으로 잘린, outW×outH) 프레임 좌표 */
    fun toSent(r: Rect, crop: Rect?, outW: Int, outH: Int): Rect {
        val x = (r.x - (crop?.x ?: 0)).coerceIn(0, outW - 1)
        val y = (r.y - (crop?.y ?: 0)).coerceIn(0, outH - 1)
        return Rect(x, y, r.w.coerceAtMost(outW - x), r.h.coerceAtMost(outH - y))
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
