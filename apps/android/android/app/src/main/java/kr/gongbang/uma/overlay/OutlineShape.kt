package kr.gongbang.uma.overlay

import kr.gongbang.uma.capture.OverlayOcclusion.Box

/**
 * 테두리 하나가 차지하는 자리(화면 px, 안드로이드 API 없음). 그리는 쪽(OutlineView)과 캡처에서 지우는 쪽(OutlineEraser)이
 * 같은 계산을 써서, 그린 자리와 지우는 자리가 어긋나지 않는다.
 * 선은 줄 바깥에 그려 글자를 덮지 않고, 표시는 왼쪽 위 모서리(아이콘 쪽)에 걸친다.
 */
data class OutlineShape(val target: Box, val color: Int, val label: String, val strokePx: Int, val tag: Box) {
    val top = Box(target.x - strokePx, target.y - strokePx, target.w + 2 * strokePx, strokePx)
    val bottom = Box(target.x - strokePx, target.y + target.h, target.w + 2 * strokePx, strokePx)
    val left = Box(target.x - strokePx, target.y, strokePx, target.h)
    val right = Box(target.x + target.w, target.y, strokePx, target.h)

    val lines get() = listOf(top, bottom, left, right)

    companion object {
        /** tagW×tagH: 표시 칸 크기. 화면 위로 나가지 않게 내린다 */
        fun of(target: Box, color: Int, label: String, strokePx: Int, tagW: Int, tagH: Int): OutlineShape {
            val tag = Box(target.x - strokePx, (target.y - strokePx - tagH / 2).coerceAtLeast(0), tagW, tagH)
            return OutlineShape(target, color, label, strokePx, tag)
        }
    }
}
