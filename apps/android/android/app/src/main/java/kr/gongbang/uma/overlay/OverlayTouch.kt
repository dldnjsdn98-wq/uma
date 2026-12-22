package kr.gongbang.uma.overlay

import android.annotation.SuppressLint
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager

/** 버블 터치: 끌어서 옮기고(놓으면 가장자리에 붙음), 누르기·길게 누르기를 가른다 */
@SuppressLint("ClickableViewAccessibility")
internal class BubbleTouch(
    private val screen: OverlayScreen,
    private val params: WindowManager.LayoutParams,
    private val prefs: OverlayPrefs,
    private val on: Actions,
) : View.OnTouchListener {
    interface Actions {
        /** 창 위치(params)를 바꿨다: 창에 반영한다 */
        fun moved()
        fun tapped()
        fun longPressed()
    }

    private var startX = 0
    private var startY = 0
    private var downX = 0f
    private var downY = 0f
    private var dragging = false
    private var downAt = 0L

    override fun onTouch(v: View, e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startX = params.x
                startY = params.y
                downX = e.rawX
                downY = e.rawY
                dragging = false
                downAt = e.eventTime
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = e.rawX - downX
                val dy = e.rawY - downY
                val slop = ViewConfiguration.get(v.context).scaledTouchSlop.toFloat()
                if (!dragging && !OverlayGeometry.isTap(dx, dy, slop)) dragging = true
                if (dragging) {
                    params.x = startX + dx.toInt()
                    params.y = startY + dy.toInt()
                    on.moved()
                }
            }
            MotionEvent.ACTION_UP -> when {
                dragging -> drop()
                e.eventTime - downAt >= ViewConfiguration.getLongPressTimeout() -> on.longPressed()
                else -> {
                    v.performClick()
                    on.tapped()
                }
            }
        }
        return true
    }

    private fun drop() {
        val (sw, sh) = screen.size()
        val box = screen.safe(OverlayGeometry.snapToEdge(OverlayGeometry.Box(params.x, params.y, params.width, params.height), sw, sh))
        params.x = box.x
        params.y = box.y
        on.moved()
        val (fx, fy) = OverlayGeometry.toFraction(box, sw, sh)
        prefs.bubbleX = fx
        prefs.bubbleY = fy
    }
}

/** 패널 위쪽 손잡이: 끌어서 옮긴다. [attached]가 거짓이면(패널을 이미 없앰) 받지 않는다 */
@SuppressLint("ClickableViewAccessibility")
internal class PanelMoveTouch(
    private val screen: OverlayScreen,
    private val params: WindowManager.LayoutParams,
    private val prefs: OverlayPrefs,
    private val attached: () -> Boolean,
    private val moved: () -> Unit,
) : View.OnTouchListener {
    private var startX = 0
    private var startY = 0
    private var downX = 0f
    private var downY = 0f

    override fun onTouch(v: View, e: MotionEvent): Boolean {
        if (!attached()) return false
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startX = params.x
                startY = params.y
                downX = e.rawX
                downY = e.rawY
            }
            MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP -> {
                val (sw, sh) = screen.size()
                val box = screen.safe(OverlayGeometry.clamp(
                    OverlayGeometry.Box(startX + (e.rawX - downX).toInt(), startY + (e.rawY - downY).toInt(), params.width, params.height),
                    sw,
                    sh,
                ))
                params.x = box.x
                params.y = box.y
                moved()
                if (e.actionMasked == MotionEvent.ACTION_UP) prefs.savePanelPosition(box, sw, sh)
            }
        }
        return true
    }
}

/** 패널 오른쪽 아래 손잡이: 왼쪽 위 모서리를 둔 채 크기를 바꾼다. [attached]가 거짓이면 받지 않는다 */
@SuppressLint("ClickableViewAccessibility")
internal class PanelResizeTouch(
    private val screen: OverlayScreen,
    private val params: WindowManager.LayoutParams,
    private val prefs: OverlayPrefs,
    private val attached: () -> Boolean,
    private val resized: () -> Unit,
) : View.OnTouchListener {
    private var startW = 0
    private var startH = 0
    private var downX = 0f
    private var downY = 0f

    override fun onTouch(v: View, e: MotionEvent): Boolean {
        if (!attached()) return false
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startW = params.width
                startH = params.height
                downX = e.rawX
                downY = e.rawY
            }
            MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP -> {
                val (sw, sh) = screen.size()
                val i = screen.insets()
                // 안전 영역 오른쪽·아래 끝까지만 늘린다(왼쪽 위 모서리는 그대로)
                val box = OverlayGeometry.resized(
                    OverlayGeometry.Box(params.x, params.y, startW, startH),
                    (e.rawX - downX).toInt(),
                    (e.rawY - downY).toInt(),
                    screen.dp(PanelWindow.MIN_DP),
                    sw - i.right,
                    sh - i.bottom,
                )
                params.x = box.x
                params.y = box.y
                params.width = box.w
                params.height = box.h
                resized()
                if (e.actionMasked == MotionEvent.ACTION_UP) {
                    prefs.panelW = box.w.toFloat() / sw
                    prefs.panelH = box.h.toFloat() / sh
                    prefs.savePanelPosition(box, sw, sh)
                }
            }
        }
        return true
    }
}

private fun OverlayPrefs.savePanelPosition(box: OverlayGeometry.Box, sw: Int, sh: Int) {
    val (fx, fy) = OverlayGeometry.toFraction(box, sw, sh)
    panelX = fx
    panelY = fy
}
