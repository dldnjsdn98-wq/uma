package kr.gongbang.uma.overlay

import kotlin.math.min
import kotlin.math.roundToInt
import kr.gongbang.uma.capture.OverlayOcclusion.Box

/**
 * 테두리 하나가 차지하는 자리(화면 px, 안드로이드 API 없음). 그리는 쪽(OutlineView)과 캡처에서 지우는 쪽(OutlineEraser)이
 * 같은 계산을 써서, 그린 자리와 지우는 자리가 어긋나지 않는다.
 * 선은 줄 바깥에 그려 글자를 덮지 않고, 표시는 스킬 이름(왼쪽 62%)과 필요 Pt(오른쪽) 사이, 줄 위쪽 1/4 안에 둔다.
 */
data class OutlineShape(val target: Box, val color: Int, val label: String, val strokePx: Int, val tag: Box) {
    val top = Box(target.x - strokePx, target.y - strokePx, target.w + 2 * strokePx, strokePx)
    val bottom = Box(target.x - strokePx, target.y + target.h, target.w + 2 * strokePx, strokePx)
    val left = Box(target.x - strokePx, target.y, strokePx, target.h)
    val right = Box(target.x + target.w, target.y, strokePx, target.h)

    val lines get() = listOf(top, bottom, left, right)

    private fun touches(b: Box) = (listOf(target, tag) + lines).any { it.x < b.x + b.w && b.x < it.x + it.w && it.y < b.y + b.h && b.y < it.y + it.h }

    companion object {
        private const val TAG_FROM = 0.62
        private const val TAG_TO = 0.72
        private const val TAG_HEIGHT = 0.25

        /** [panel](펼친 패널)과 겹치지 않는 것만. 테두리 창은 패널보다 위에 있어 그대로 두면 패널의 글 위에 그려진다(D482) */
        fun outside(shapes: List<OutlineShape>, panel: Box?): List<OutlineShape> =
            if (panel == null) shapes else shapes.filterNot { it.touches(panel) }

        /**
         * tagW×tagH: 표시 칸의 알맞은 크기. 자리가 작으면 그 안으로 줄인다.
         * room: 표시를 두어도 되는 자리(T26). 그 가운데에 둔다. 없으면 스킬 줄에 맞춘 자리
         */
        fun of(target: Box, color: Int, label: String, strokePx: Int, tagW: Int, tagH: Int, room: Box? = null): OutlineShape {
            if (room != null) {
                val w = min(tagW, room.w)
                val h = min(tagH, room.h)
                return OutlineShape(target, color, label, strokePx, Box(room.x + (room.w - w) / 2, room.y + (room.h - h) / 2, w, h))
            }
            val x = target.x + (target.w * TAG_FROM).roundToInt()
            val w = min(tagW, target.x + (target.w * TAG_TO).toInt() - x).coerceAtLeast(1)
            val h = min(tagH, (target.h * TAG_HEIGHT).toInt()).coerceAtLeast(1)
            return OutlineShape(target, color, label, strokePx, Box(x, target.y, w, h))
        }
    }
}
