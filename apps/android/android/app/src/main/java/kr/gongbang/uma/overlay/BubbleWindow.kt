package kr.gongbang.uma.overlay

import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.core.content.ContextCompat
import kr.gongbang.uma.R

/** 버블 창의 뷰(아이콘 + 배지)와 창 위치. 띄우고 옮기는 일은 OverlayController가 한다 */
internal class BubbleWindow(private val app: Context, private val screen: OverlayScreen, prefs: OverlayPrefs) {
    private val iconBg = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(ContextCompat.getColor(app, R.color.overlay_bubble))
    }
    private val icon = ImageView(app).apply {
        setImageResource(R.mipmap.ic_launcher_round)
        background = iconBg
        elevation = screen.dp(4).toFloat()
        contentDescription = app.getString(R.string.overlay_bubble)
    }
    private val badge = TextView(app).apply {
        visibility = View.GONE
        setTextColor(ContextCompat.getColor(app, R.color.overlay_badge_text))
        textSize = 11f
        gravity = Gravity.CENTER
        minWidth = screen.dp(18)
        setPadding(screen.dp(4), 0, screen.dp(4), 0)
        background = GradientDrawable().apply {
            cornerRadius = screen.dp(9).toFloat()
            setColor(ContextCompat.getColor(app, R.color.overlay_badge))
        }
        elevation = screen.dp(6).toFloat()
    }

    val root = FrameLayout(app).apply {
        val size = screen.dp(ICON_DP)
        addView(icon, FrameLayout.LayoutParams(size, size, Gravity.CENTER))
        addView(badge, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, screen.dp(18), Gravity.TOP or Gravity.END))
    }
    val params: WindowManager.LayoutParams

    init {
        val total = screen.dp(ICON_DP) + screen.dp(8)
        val box = box(screen, prefs, total, total)
        params = screen.windowParams(box.x, box.y, total, total)
    }

    /** 겉모습: 클릭 통과 중이면 강조색 테두리를 두르고 아이콘을 흐리게(패널을 누를 수 없다는 표시) */
    fun style(clickThrough: Boolean) {
        val s = ClickThroughUi.bubble(clickThrough)
        iconBg.setStroke(screen.dp(s.ringDp), ContextCompat.getColor(app, R.color.overlay_clickthrough))
        icon.alpha = s.iconAlpha
        icon.contentDescription = app.getString(
            if (clickThrough) R.string.overlay_bubble_clickthrough else R.string.overlay_bubble,
        )
    }

    fun setBadge(text: String?) {
        badge.text = text ?: ""
        badge.visibility = if (text.isNullOrEmpty()) View.GONE else View.VISIBLE
    }

    /** 기억한 비율로 지금 화면에 다시 놓는다(창 갱신은 부르는 쪽이) */
    fun place(prefs: OverlayPrefs) {
        val box = box(screen, prefs, params.width, params.height)
        params.x = box.x
        params.y = box.y
    }

    private companion object {
        const val ICON_DP = 52

        fun box(screen: OverlayScreen, p: OverlayPrefs, w: Int, h: Int): OverlayGeometry.Box {
            val (sw, sh) = screen.size()
            return screen.safe(OverlayGeometry.fromFraction(p.bubbleX, p.bubbleY, w, h, sw, sh))
        }
    }
}
