package kr.gongbang.uma.overlay

import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.core.content.ContextCompat
import kr.gongbang.uma.R

/**
 * 패널 창의 뷰(WebView + 옮기기·크기 손잡이)와 창 위치·크기. 띄우고 옮기는 일은 OverlayController가 한다.
 * WebView는 처음 펼칠 때 넣는다([attach]): 창만 먼저 숨겨서 띄워 두어 버블보다 아래에 있게 한다.
 */
internal class PanelWindow(
    private val app: Context,
    private val screen: OverlayScreen,
    private val theme: OverlayTheme,
    prefs: OverlayPrefs,
) {
    var web: PanelWeb? = null
        private set

    private val gripBar = View(app).apply { contentDescription = app.getString(R.string.overlay_move) }
    private val resizeIcon = ImageView(app).apply {
        setImageResource(R.drawable.ic_resize_handle)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    /** 옮기기 손잡이. 보이는 막대(36×4dp)보다 넓게 잡히도록 터치 영역을 둔다 */
    val grip = FrameLayout(app).apply {
        addView(gripBar, FrameLayout.LayoutParams(screen.dp(36), screen.dp(4), Gravity.CENTER))
        excludeFromSystemGestures(this)
    }

    /** 크기 손잡이: 보이는 빗금(20dp) + 48dp 터치 영역. 화면 가장자리의 시스템 뒤로가기 제스처가 끌기를 가로채지 않게 제외 영역으로 둔다 */
    val resize = FrameLayout(app).apply {
        contentDescription = app.getString(R.string.overlay_resize)
        addView(
            resizeIcon,
            FrameLayout.LayoutParams(screen.dp(20), screen.dp(20), Gravity.BOTTOM or Gravity.END).apply {
                marginEnd = screen.dp(4)
                bottomMargin = screen.dp(4)
            },
        )
        excludeFromSystemGestures(this)
    }

    val root = FrameLayout(app).apply {
        alpha = prefs.opacity
        clipToOutline = true
        elevation = screen.dp(8).toFloat()
        addView(
            grip,
            FrameLayout.LayoutParams(
                screen.dp(96),
                screen.dp(OverlayGeometry.GRIP_TOUCH_DP),
                Gravity.TOP or Gravity.CENTER_HORIZONTAL,
            ),
        )
        val handle = screen.dp(OverlayGeometry.HANDLE_TOUCH_DP)
        addView(resize, FrameLayout.LayoutParams(handle, handle, Gravity.BOTTOM or Gravity.END))
    }
    val params: WindowManager.LayoutParams = box(prefs).let { screen.windowParams(it.x, it.y, it.w, it.h) }

    /** 지금 칠해져 있는 바탕색(ARGB). 프레임에 패널이 찍혔는지는 이 색으로 본다 */
    var paintedColor = 0
        private set

    init {
        paint()
    }

    /** 지금 테마의 색으로 칠한다(만들 때와 라이트·다크가 바뀔 때). 바탕색이 바뀌었으면 true */
    fun paint(): Boolean {
        val was = paintedColor
        val colors = theme.context()
        paintedColor = ContextCompat.getColor(colors, R.color.overlay_panel)
        root.background = GradientDrawable().apply {
            cornerRadius = screen.dp(12).toFloat()
            setColor(paintedColor)
        }
        val grip = ContextCompat.getColor(colors, R.color.overlay_grip)
        gripBar.background = GradientDrawable().apply {
            cornerRadius = screen.dp(2).toFloat()
            setColor(grip)
        }
        resizeIcon.setColorFilter(grip)
        return paintedColor != was
    }

    /** WebView를 손잡이 아래에 넣는다 */
    fun attach(w: PanelWeb) {
        dropWeb()
        web = w
        root.addView(
            w.view,
            0,
            FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT).apply {
                topMargin = screen.dp(TOP_MARGIN_DP)
            },
        )
    }

    /** WebView를 없앤다. 창은 둔다 */
    fun dropWeb() {
        val w = web ?: return
        web = null
        root.removeView(w.view)
        w.view.destroy()
    }

    /** 터치를 받지 않고 모두 게임으로 보낼지(창 갱신은 부르는 쪽이) */
    fun setTouchable(on: Boolean) {
        val flag = WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        params.flags = if (on) params.flags and flag.inv() else params.flags or flag
    }

    /** 기억한 비율로(없으면 화면비에 맞는 처음 자리에) 다시 놓는다(창 갱신은 부르는 쪽이) */
    fun place(prefs: OverlayPrefs) {
        val box = box(prefs)
        params.x = box.x
        params.y = box.y
        params.width = box.w
        params.height = box.h
    }

    private fun box(prefs: OverlayPrefs): OverlayGeometry.Box {
        val (sw, sh) = screen.size()
        val p = prefs.at(sw, sh)
        if (!p.panelPlaced) return PanelPlace.first(sw, sh, screen.insets(), screen::dp)
        val (pw, ph) = OverlayGeometry.panelSize(p.panelW, p.panelH, sw, sh, screen.dp(MIN_W_DP), screen.dp(MIN_H_DP))
        return screen.safe(OverlayGeometry.fromFraction(p.panelX, p.panelY, pw, ph, sw, sh))
    }

    /** 손잡이 영역에서는 시스템 제스처(가장자리 뒤로가기 등)를 받지 않는다(Android 10+) */
    private fun excludeFromSystemGestures(v: View) {
        v.addOnLayoutChangeListener { view, _, _, _, _, _, _, _, _ ->
            view.systemGestureExclusionRects = listOf(android.graphics.Rect(0, 0, view.width, view.height))
        }
    }

    companion object {
        /** 패널 위 여백(손잡이 줄). 바탕색만 있어 프레임에 패널이 찍혔는지 보는 자리 */
        const val TOP_MARGIN_DP = 14

        /** 패널 최소 폭·높이. 폰의 제목 띠와 선택지 사이에 들어가는 높이다(PanelPlace) */
        const val MIN_W_DP = 200
        const val MIN_H_DP = 150
    }
}
