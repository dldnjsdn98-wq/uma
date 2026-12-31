package kr.gongbang.uma.capture

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kr.gongbang.uma.capture.OverlayOcclusion.Box
import kr.gongbang.uma.overlay.OutlineShape

/**
 * 프레임에 찍힌 우리 테두리(TRN-12)를 둘레 픽셀로 메운다(안드로이드 API 없음). 전체 화면 공유는 테두리까지 찍으므로,
 * 그대로 보내면 줄 인식·화면 판별·스크롤 추적이 달라질 수 있다.
 *  - 정말 찍힌 테두리만 메운다: 그 자리의 선 색이 맞을 때만. 단일 앱 공유나 그리기 전·지운 뒤의 프레임은 건드리지 않는다.
 *  - 창이 반투명(alpha)이라 찍힌 색은 (선 색 × alpha + 바탕 × (1 − alpha))이다. 바탕은 선 바로 바깥 픽셀로 어림한다.
 */
object OutlineEraser {
    /** 프레임 픽셀(ARGB)을 읽고 쓰는 자리. 필요한 띠만 읽으려고 비트맵을 통째로 꺼내지 않는다 */
    interface Pixels {
        val width: Int
        val height: Int
        fun read(x: Int, y: Int, w: Int, h: Int): IntArray
        fun write(px: IntArray, x: Int, y: Int, w: Int, h: Int)
    }

    /** 축소하면서 선 가장자리가 번진 폭(프레임 px) */
    private const val BLUR = 2
    private const val TOL = 30
    private const val MATCH_SHARE = 0.7

    /** 찍힌 테두리를 메우고 그 수를 돌려준다 */
    fun erase(p: Pixels, shapes: List<OutlineShape>, alpha: Float, screenW: Int, screenH: Int): Int {
        if (screenW <= 0 || screenH <= 0) return 0
        val sx = p.width.toDouble() / screenW
        val sy = p.height.toDouble() / screenH
        val seen = shapes.filter { captured(p, it, alpha, sx, sy) }
        for (s in seen) {
            // 표시 칸이 선에 닿아 있으면 그 선까지 함께 메운다: 따로 메우면 서로의 색을 읽는다
            val tag = tagWithLine(s, sx, sy)
            if (!tag.vertical) fill(p, tag.box, sx, sy, vertical = false)
            // 세로 선 먼저: 가로 선은 모서리에서 이미 메운 바깥 픽셀을 읽어야 선 색이 남지 않는다
            fill(p, s.left, sx, sy, vertical = false)
            fill(p, s.right, sx, sy, vertical = false)
            if (tag.vertical) fill(p, tag.box, sx, sy, vertical = true)
            fill(p, s.top, sx, sy, vertical = true)
            fill(p, s.bottom, sx, sy, vertical = true)
        }
        return seen.size
    }

    private class Tag(val box: Box, val vertical: Boolean)

    /** 표시 칸 + 닿아 있는 선 토막. 선을 가로지르는 방향으로 메운다. 어느 선에도 닿지 않으면 칸만 위아래로 */
    private fun tagWithLine(s: OutlineShape, sx: Double, sy: Double): Tag {
        val t = s.tag
        val nearX = ((2 * BLUR + 1) / sx).toInt()
        val nearY = ((2 * BLUR + 1) / sy).toInt()
        for (line in listOf(s.top, s.bottom)) {
            val beside = t.x < line.x + line.w && line.x < t.x + t.w
            if (!beside || t.y > line.y + line.h + nearY || line.y > t.y + t.h + nearY) continue
            val y0 = min(t.y, line.y)
            return Tag(Box(t.x, y0, t.w, max(t.y + t.h, line.y + line.h) - y0), vertical = true)
        }
        for (line in listOf(s.left, s.right)) {
            val beside = t.y < line.y + line.h && line.y < t.y + t.h
            if (!beside || t.x > line.x + line.w + nearX || line.x > t.x + t.w + nearX) continue
            val x0 = min(t.x, line.x)
            return Tag(Box(x0, t.y, max(t.x + t.w, line.x + line.w) - x0, t.h), vertical = false)
        }
        return Tag(t, vertical = true)
    }

    /** 위·아래 선의 가운데 줄이 선 색인지 */
    private fun captured(p: Pixels, s: OutlineShape, alpha: Float, sx: Double, sy: Double): Boolean {
        var n = 0
        var hit = 0
        for (line in listOf(s.top, s.bottom)) {
            val y = ((line.y + line.h / 2.0) * sy).toInt()
            val x0 = (line.x * sx).toInt().coerceIn(0, p.width)
            val x1 = ((line.x + line.w) * sx).toInt().coerceIn(0, p.width)
            if (y !in 0 until p.height || x1 <= x0) continue
            val seen = p.read(x0, y, x1 - x0, 1)
            val gap = ceil(line.h * sy / 2).toInt() + BLUR
            val around = listOf(y - gap, y + gap).filter { it in 0 until p.height }.map { p.read(x0, it, x1 - x0, 1) }
            for (i in seen.indices) {
                n++
                if (around.any { blended(seen[i], s.color, it[i], alpha) }) hit++
            }
        }
        return n > 0 && hit >= n * MATCH_SHARE
    }

    /** 찍힌 색 c가 선 색을 바탕 bg 위에 alpha로 섞은 색과 맞는지 */
    private fun blended(c: Int, color: Int, bg: Int, alpha: Float): Boolean {
        for (shift in intArrayOf(16, 8, 0)) {
            val want = ((color shr shift) and 0xff) * alpha + ((bg shr shift) and 0xff) * (1 - alpha)
            if (abs(((c shr shift) and 0xff) - want) > TOL) return false
        }
        return true
    }

    /** 띠를 양옆(세로면 위아래) 바깥 픽셀 사이의 색으로 잇는다. 한쪽이 프레임 밖이면 다른 쪽 색으로 */
    private fun fill(p: Pixels, b: Box, sx: Double, sy: Double, vertical: Boolean) {
        val x0 = max(0, floor(b.x * sx).toInt() - BLUR)
        val y0 = max(0, floor(b.y * sy).toInt() - BLUR)
        val x1 = min(p.width, ceil((b.x + b.w) * sx).toInt() + BLUR)
        val y1 = min(p.height, ceil((b.y + b.h) * sy).toInt() + BLUR)
        if (x1 <= x0 || y1 <= y0) return
        val w = x1 - x0
        val h = y1 - y0
        val before = when {
            vertical -> if (y0 > 0) p.read(x0, y0 - 1, w, 1) else null
            else -> if (x0 > 0) p.read(x0 - 1, y0, 1, h) else null
        }
        val after = when {
            vertical -> if (y1 < p.height) p.read(x0, y1, w, 1) else null
            else -> if (x1 < p.width) p.read(x1, y0, 1, h) else null
        }
        val a = before ?: after ?: return
        val z = after ?: a
        val len = if (vertical) h else w
        val out = IntArray(w * h) { i ->
            val along = if (vertical) i % w else i / w
            val across = if (vertical) i / w else i % w
            mix(a[along], z[along], across + 1, len + 1)
        }
        p.write(out, x0, y0, w, h)
    }

    private fun mix(a: Int, b: Int, t: Int, n: Int): Int {
        fun ch(shift: Int) = (((a shr shift) and 0xff) * (n - t) + ((b shr shift) and 0xff) * t) / n shl shift
        return (0xff shl 24) or ch(16) or ch(8) or ch(0)
    }
}
