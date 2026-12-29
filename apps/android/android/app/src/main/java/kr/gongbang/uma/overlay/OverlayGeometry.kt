package kr.gongbang.uma.overlay

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 버블·패널 위치와 크기 계산(안드로이드 API 없음, JVM 단위 테스트).
 * 위치는 화면 크기에 대한 비율로 기억해 회전·해상도 변경 뒤에도 같은 자리 근처에 둔다.
 */
object OverlayGeometry {
    /** 손잡이 터치 영역(dp): 크기 바꾸기 48 이상(접근성 최소 터치 크기), 옮기기 막대 줄 높이 */
    const val HANDLE_TOUCH_DP = 48
    const val GRIP_TOUCH_DP = 24

    data class Box(val x: Int, val y: Int, val w: Int, val h: Int) {
        fun overlaps(o: Box): Boolean = x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h
    }

    /** 시스템 막대·노치(컷아웃)가 차지하는 화면 가장자리 두께 */
    data class Insets(val left: Int = 0, val top: Int = 0, val right: Int = 0, val bottom: Int = 0)

    /** 상태 표시줄·내비게이션 바·노치 두께를 가장자리별로 모은다(겹치는 쪽은 큰 값) */
    fun barInsets(portrait: Boolean, status: Int, nav: Int, cutout: Insets): Insets = Insets(
        left = cutout.left,
        top = max(status, cutout.top),
        right = if (portrait) cutout.right else max(nav, cutout.right),
        bottom = if (portrait) max(nav, cutout.bottom) else cutout.bottom,
    )

    /**
     * 안전 영역(화면에서 막대·노치를 뺀 곳) 안으로 맞춘다. 크기가 안전 영역보다 크면 줄인다.
     * 버블·패널이 상단바·노치·내비게이션 바를 덮지 않게 한다.
     */
    fun inset(b: Box, screenW: Int, screenH: Int, i: Insets): Box {
        val left = i.left.coerceIn(0, screenW - 1)
        val top = i.top.coerceIn(0, screenH - 1)
        val aw = (screenW - left - i.right.coerceAtLeast(0)).coerceAtLeast(1)
        val ah = (screenH - top - i.bottom.coerceAtLeast(0)).coerceAtLeast(1)
        val c = clamp(Box(b.x - left, b.y - top, b.w, b.h), aw, ah)
        return c.copy(x = c.x + left, y = c.y + top)
    }

    /** 화면 안으로 맞춘다(크기가 화면보다 크면 줄인다) */
    fun clamp(b: Box, screenW: Int, screenH: Int): Box {
        val w = min(b.w, screenW).coerceAtLeast(1)
        val h = min(b.h, screenH).coerceAtLeast(1)
        return Box(b.x.coerceIn(0, max(0, screenW - w)), b.y.coerceIn(0, max(0, screenH - h)), w, h)
    }

    /** 왼쪽 위 모서리 비율(0~1) → 픽셀. 비율은 움직일 수 있는 범위 기준이다 */
    fun fromFraction(fx: Float, fy: Float, w: Int, h: Int, screenW: Int, screenH: Int): Box =
        clamp(
            Box(
                (fx.coerceIn(0f, 1f) * max(0, screenW - w)).roundToInt(),
                (fy.coerceIn(0f, 1f) * max(0, screenH - h)).roundToInt(),
                w,
                h,
            ),
            screenW,
            screenH,
        )

    fun toFraction(b: Box, screenW: Int, screenH: Int): Pair<Float, Float> {
        val rx = max(0, screenW - b.w)
        val ry = max(0, screenH - b.h)
        return (if (rx == 0) 0f else b.x.toFloat() / rx) to (if (ry == 0) 0f else b.y.toFloat() / ry)
    }

    /** 버블을 놓으면 가까운 좌우 가장자리로 붙인다 */
    fun snapToEdge(b: Box, screenW: Int, screenH: Int): Box {
        val c = clamp(b, screenW, screenH)
        val left = c.x + c.w / 2 < screenW / 2
        return c.copy(x = if (left) 0 else screenW - c.w)
    }

    /** 우리 앱 위에서 비켜 둘 버블(w×h): 있던 자리([b])와 같은 높이의 같은 가장자리에 붙인다 */
    fun tucked(b: Box, w: Int, h: Int, screenW: Int, screenH: Int, i: Insets): Box {
        val left = b.x + b.w / 2 < screenW / 2
        return inset(Box(if (left) 0 else screenW - w, b.y + (b.h - h) / 2, w, h), screenW, screenH, i)
    }

    /** 버블을 끄는 동안 보이는 닫기 자리: 안전 영역 아래 가운데, 아래에서 margin만큼 띄운다 */
    fun closeTarget(screenW: Int, screenH: Int, i: Insets, size: Int, margin: Int): Box {
        val left = i.left + (screenW - i.left - i.right - size) / 2
        return inset(Box(left, screenH - i.bottom - margin - size, size, size), screenW, screenH, i)
    }

    /**
     * 버블 가운데가 닫기 자리 가운데에서 reach 안에 들어왔는지. 경계에서 깜빡이지 않게 이미 들어와 있으면(was) 조금 더
     * 벗어나야 나간 것으로 본다. 아래 가장자리 전체가 아니라 이 둘레만 닫힌다.
     */
    fun overCloseTarget(bubble: Box, target: Box, reach: Int, was: Boolean): Boolean {
        val dx = (bubble.x + bubble.w / 2f) - (target.x + target.w / 2f)
        val dy = (bubble.y + bubble.h / 2f) - (target.y + target.h / 2f)
        return isTap(dx, dy, if (was) reach * 1.2f else reach.toFloat())
    }

    /**
     * 펼친 패널과 겹치는 버블이 잠깐 비켜 있을 자리. 같은 가장자리의 패널 위·아래 중 가까운 쪽, 없으면 반대쪽 가장자리.
     * 빈 곳이 없으면(패널이 화면을 거의 채움) 패널 위에 겹쳐 두되, 위 줄(닫기·클릭 통과 단추)과 아래 줄(크기 손잡이)은
     * [barPx]만큼 비운다. 겹치지 않으면 그대로 둔다.
     */
    fun besidePanel(b: Box, panel: Box, screenW: Int, screenH: Int, i: Insets, gap: Int, barPx: Int): Box {
        if (!b.overlaps(panel)) return b
        fun fits(c: Box) = !c.overlaps(panel) && inset(c, screenW, screenH, i) == c
        val vertical = listOf(b.copy(y = panel.y - gap - b.h), b.copy(y = panel.y + panel.h + gap))
        vertical.filter(::fits).minByOrNull { abs(it.y - b.y) }?.let { return it }
        val sides = listOf(b.copy(x = i.left), b.copy(x = screenW - i.right - b.w))
        sides.firstOrNull(::fits)?.let { return it }
        val top = panel.y + barPx
        val bottom = max(top, panel.y + panel.h - barPx - b.h)
        return inset(b.copy(y = b.y.coerceIn(top, bottom)), screenW, screenH, i)
    }

    /** 패널 크기(화면 비율)를 픽셀로. 최소 크기를 지킨다 */
    fun panelSize(fw: Float, fh: Float, screenW: Int, screenH: Int, minW: Int, minH: Int): Pair<Int, Int> {
        val w = (fw * screenW).roundToInt().coerceIn(min(minW, screenW), screenW)
        val h = (fh * screenH).roundToInt().coerceIn(min(minH, screenH), screenH)
        return w to h
    }

    /**
     * 오른쪽 아래 손잡이로 크기 바꾸기: 왼쪽 위 모서리는 그대로 두고 끈 만큼 늘리거나 줄인다.
     * 최소 크기를 지키고, 화면(또는 안전 영역) 오른쪽·아래를 넘지 않게 자른다(옮기지 않음).
     */
    fun resized(start: Box, dx: Int, dy: Int, minW: Int, minH: Int, screenW: Int, screenH: Int): Box {
        val maxW = (screenW - start.x).coerceAtLeast(1)
        val maxH = (screenH - start.y).coerceAtLeast(1)
        val w = (start.w + dx).coerceAtLeast(min(minW, maxW)).coerceAtMost(maxW)
        val h = (start.h + dy).coerceAtLeast(min(minH, maxH)).coerceAtMost(maxH)
        return start.copy(w = w, h = h)
    }

    /** 탭과 끌기를 가른다 */
    fun isTap(dx: Float, dy: Float, slop: Float): Boolean = dx * dx + dy * dy <= slop * slop
}
