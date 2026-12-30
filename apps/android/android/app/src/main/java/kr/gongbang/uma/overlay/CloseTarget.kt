package kr.gongbang.uma.overlay

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.util.Log
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.WindowManager
import androidx.core.content.ContextCompat
import kr.gongbang.uma.R

/**
 * 버블을 끄는 동안만 화면 아래 가운데에 뜨는 닫기 자리(X 원). 터치는 받지 않는다: 놓은 자리는 버블의 끌기가 판정한다.
 * 메인 스레드에서만 쓴다.
 */
internal class CloseTarget(
    private val app: Context,
    private val wm: WindowManager,
    private val screen: OverlayScreen,
    private val theme: OverlayTheme,
) {
    private var view: Mark? = null
    private var box = OverlayGeometry.Box(0, 0, 0, 0)

    val shown: Boolean get() = view != null

    /** 버블이 닫기 자리에 와 있는지 */
    var over = false
        private set

    fun show() {
        if (view != null) return
        val (sw, sh) = screen.size()
        box = OverlayGeometry.closeTarget(sw, sh, screen.insets(), screen.dp(SIZE_DP), screen.dp(MARGIN_DP))
        over = false
        val p = screen.windowParams(box.x, box.y, box.w, box.h)
        p.flags = p.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        val v = Mark(app, screen, theme.context())
        try {
            wm.addView(v, p)
            view = v
        } catch (e: RuntimeException) {
            // 그사이 권한이 꺼졌다: 닫기 자리 없이 옮기기만 된다
            Log.w("UmaOverlay", "close target", e)
        }
    }

    /** 버블이 옮겨졌다. 자리에 막 들어왔으면 짧게 진동한다 */
    fun track(bubble: OverlayGeometry.Box, haptics: View) {
        val v = view ?: return
        // 화면 밖까지 끌어도 보이는 자리로 판정한다
        val now = OverlayGeometry.overCloseTarget(screen.safe(bubble), box, screen.dp(REACH_DP), over)
        if (now == over) return
        over = now
        v.active = now
        if (now) haptics.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
    }

    fun hide() {
        val v = view ?: return
        view = null
        over = false
        try {
            wm.removeViewImmediate(v)
        } catch (e: IllegalArgumentException) {
            // 시스템이 먼저 떼어 냈다
        }
    }

    @SuppressLint("ViewConstructor")
    private class Mark(ctx: Context, private val screen: OverlayScreen, private val colors: Context) : View(ctx) {
        private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setShadowLayer(screen.dp(4).toFloat(), 0f, screen.dp(2).toFloat(), 0x4D111814)
        }
        private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeCap = Paint.Cap.ROUND
        }

        init {
            importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
            scaleX = IDLE_SCALE
            scaleY = IDLE_SCALE
        }

        var active = false
            set(v) {
                field = v
                invalidate()
                // 크기는 transform으로만 바꾼다. 기기에서 애니메이션을 껐으면 바로 바뀐다
                val s = if (v) 1f else IDLE_SCALE
                animate().scaleX(s).scaleY(s).setDuration(GROW_MS)
            }

        private fun color(id: Int) = ContextCompat.getColor(colors, id)

        override fun onDraw(c: Canvas) {
            val cx = width / 2f
            val cy = height / 2f
            val stroke = screen.dp(2).toFloat()
            val r = screen.dp(ACTIVE_RADIUS_DP - SHADOW_DP).toFloat()
            fill.color = color(if (active) R.color.look_alert else R.color.look_glass)
            c.drawCircle(cx, cy, r, fill)
            // 테두리: 밝은 게임 위의 밝은 원, 어두운 게임 위의 어두운 원도 보이게
            line.strokeWidth = stroke
            line.color = color(if (active) R.color.look_on_alert else R.color.look_line_strong)
            c.drawCircle(cx, cy, r - stroke / 2, line)
            if (!active) line.color = color(R.color.look_text)
            val x = r * 0.32f
            line.strokeWidth = stroke * 1.5f
            c.drawLine(cx - x, cy - x, cx + x, cy + x, line)
            c.drawLine(cx - x, cy + x, cx + x, cy - x, line)
        }
    }

    private companion object {
        const val ACTIVE_RADIUS_DP = 40

        /** 버블이 오기 전의 크기(반지름 약 28dp) */
        const val IDLE_SCALE = 0.75f
        const val GROW_MS = 120L

        /** 그림자가 창 안에 들게 비우는 폭 */
        const val SHADOW_DP = 3
        const val SIZE_DP = ACTIVE_RADIUS_DP * 2
        const val MARGIN_DP = 16
        const val REACH_DP = 56
    }
}
