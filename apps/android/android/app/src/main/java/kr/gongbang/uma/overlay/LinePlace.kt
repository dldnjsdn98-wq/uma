package kr.gongbang.uma.overlay

import kotlin.math.max
import kotlin.math.min
import kr.gongbang.uma.overlay.OverlayGeometry.Box
import kr.gongbang.uma.overlay.OverlayGeometry.Insets

/** 버블 옆 한 줄(T26)을 버블의 어느 쪽에 둘지(안드로이드 API 없음, JVM 단위 테스트) */
object LinePlace {
    enum class Side { LEFT, RIGHT, BELOW, ABOVE }

    /** covers: 어디에 두어도 피할 자리와 겹쳐, 가장 덜 겹치는 쪽에 두었다 */
    data class Place(val box: Box, val side: Side, val covers: Boolean)

    /**
     * 화면 안쪽 옆 → 아래 → 위 → 바깥쪽 옆 차례로, 안전 영역에 들어가고 [avoid]와 겹치지 않는 첫 자리. 지금 있는 쪽([now])이
     * 아직 괜찮으면 그대로 둔다: 버블을 끄는 동안이나 읽는 자리가 조금 바뀔 때 이리저리 뛰지 않는다.
     */
    fun of(bubble: Box, w: Int, h: Int, avoid: List<Box>, screenW: Int, screenH: Int, i: Insets, gap: Int, now: Side? = null): Place {
        val right = bubble.x + bubble.w / 2 >= screenW / 2
        val order = if (right) listOf(Side.LEFT, Side.BELOW, Side.ABOVE, Side.RIGHT) else listOf(Side.RIGHT, Side.BELOW, Side.ABOVE, Side.LEFT)
        val y = bubble.y + (bubble.h - h) / 2
        val x = if (right) bubble.x + bubble.w - w else bubble.x
        val places = (listOfNotNull(now) + order).distinct().map { side ->
            val at = when (side) {
                Side.LEFT -> Box(bubble.x - gap - w, y, w, h)
                Side.RIGHT -> Box(bubble.x + bubble.w + gap, y, w, h)
                Side.BELOW -> Box(x, bubble.y + bubble.h + gap, w, h)
                Side.ABOVE -> Box(x, bubble.y - gap - h, w, h)
            }
            side to OverlayGeometry.inset(at, screenW, screenH, i)
        }
        val fits = places.filter { !it.second.overlaps(bubble) }.ifEmpty { places }
        val (side, box) = fits.minBy { (_, b) -> avoid.sumOf { shared(b, it) } }
        return Place(box, side, avoid.any { it.overlaps(box) })
    }

    private fun shared(a: Box, b: Box): Long {
        val w = min(a.x + a.w, b.x + b.w) - max(a.x, b.x)
        val h = min(a.y + a.h, b.y + b.h) - max(a.y, b.y)
        return if (w > 0 && h > 0) w.toLong() * h else 0
    }
}

/** 한 줄에 보일 글자와 접힘(안드로이드 API 없음). 읽는 자리를 덮을 수밖에 없으면 잠깐만 보이고 접는다 */
class LineText {
    var text: String? = null
        private set
    private var folded = false

    /** 지금 보일 글자. 접었거나 없으면 null */
    val shown: String? get() = text.takeUnless { folded }

    /** 앱이 보냈다. 접은 글자가 그대로 다시 오면 접힌 채 둔다. null로 지운 뒤에 온 것은 새 글자다 */
    fun offer(t: String?) {
        if (t != text) folded = false
        text = t
    }

    fun fold() {
        folded = true
    }
}
