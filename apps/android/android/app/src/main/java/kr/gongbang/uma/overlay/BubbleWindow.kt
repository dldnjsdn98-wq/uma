package kr.gongbang.uma.overlay

import android.annotation.SuppressLint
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
@SuppressLint("RtlHardcoded") // 화면의 왼쪽·오른쪽 가장자리다
internal class BubbleWindow(
    private val app: Context,
    private val screen: OverlayScreen,
    private val theme: OverlayTheme,
    prefs: OverlayPrefs,
) {
    private val icon = ImageView(app).apply {
        setImageResource(R.mipmap.ic_launcher_round)
        elevation = screen.dp(4).toFloat()
        contentDescription = app.getString(R.string.overlay_bubble)
    }

    /** 클릭 통과 표시 테두리. 불투명한 아이콘이 버블을 꽉 채우므로 배경이 아니라 아이콘 위에 따로 그린다(크기는 아이콘과 같다) */
    private val ring = View(app).apply {
        visibility = View.GONE
        elevation = screen.dp(5).toFloat() // 아이콘(4)과 배지(6) 사이
        outlineProvider = null // 그림자는 아이콘 것만
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private val badge = TextView(app).apply {
        visibility = View.GONE
        textSize = 11f
        gravity = Gravity.CENTER
        minWidth = screen.dp(18)
        setPadding(screen.dp(4), 0, screen.dp(4), 0)
        elevation = screen.dp(6).toFloat()
    }

    val root = FrameLayout(app).apply {
        val size = screen.dp(ICON_DP)
        addView(icon, FrameLayout.LayoutParams(size, size, Gravity.CENTER))
        addView(ring, FrameLayout.LayoutParams(size, size, Gravity.CENTER))
        addView(badge, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, screen.dp(18), Gravity.TOP or Gravity.END))
    }
    private val total = screen.dp(ICON_DP) + screen.dp(8)
    val params: WindowManager.LayoutParams = box(prefs).let { screen.windowParams(it.x, it.y, total, total) }

    /** 지금 테마의 색으로 칠한다(띄울 때와 라이트·다크가 바뀔 때) */
    fun paint(clickThrough: Boolean) {
        val colors = theme.context()
        icon.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(ContextCompat.getColor(colors, R.color.overlay_bubble))
        }
        badge.setTextColor(ContextCompat.getColor(colors, R.color.overlay_badge_text))
        badge.background = GradientDrawable().apply {
            cornerRadius = screen.dp(9).toFloat()
            setColor(ContextCompat.getColor(colors, R.color.overlay_badge))
        }
        style(clickThrough)
    }

    /** 겉모습: 클릭 통과 중이면 강조색 테두리를 두르고 아이콘을 흐리게(패널을 누를 수 없다는 표시) */
    fun style(clickThrough: Boolean) {
        val s = ClickThroughUi.bubble(clickThrough)
        ring.visibility = if (s.ringDp > 0) View.VISIBLE else View.GONE
        ring.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setStroke(screen.dp(s.ringDp), ContextCompat.getColor(theme.context(), R.color.overlay_clickthrough))
        }
        icon.alpha = s.iconAlpha
        icon.contentDescription = app.getString(
            if (clickThrough) R.string.overlay_bubble_clickthrough else R.string.overlay_bubble,
        )
    }

    fun setBadge(text: String?) {
        badge.text = text ?: ""
        showBadge()
    }

    private fun showBadge() {
        badge.visibility = if (badge.text.isEmpty() || tucked) View.GONE else View.VISIBLE
    }

    /** 우리 앱 위라 가장자리에 반쯤 숨겨 작게 두었다 */
    private var tucked = false

    /**
     * 기억한 비율로 지금 화면에 다시 놓는다(창 갱신은 부르는 쪽이). 펼친 패널과 겹치거나 우리 앱 위([aside])면 비켜 둔다:
     * 기억한 자리는 그대로다
     */
    fun place(prefs: OverlayPrefs, panel: OverlayGeometry.Box?, aside: Boolean) {
        val saved = box(prefs)
        val (sw, sh) = screen.size()
        val i = screen.insets()
        val box = when {
            panel != null -> OverlayGeometry.besidePanel(saved, panel, sw, sh, i, screen.dp(GAP_DP), screen.dp(BAR_DP))
            aside -> OverlayGeometry.tucked(saved, screen.dp(TUCK_W_DP), screen.dp(TUCK_H_DP), sw, sh, i)
            else -> saved
        }
        params.x = box.x
        params.y = box.y
        tuck(aside && panel == null, left = saved.x + saved.w / 2 < sw / 2)
    }

    /** 끌기 시작: 숨겨 두었으면 제 크기로 되돌린다. 놓으면 다시 [place]로 비켜 둔다 */
    fun untuck() = tuck(false, left = false)

    /** 숨길 때는 아이콘의 화면 안쪽 절반만 창에 들어온다 */
    private fun tuck(on: Boolean, left: Boolean) {
        tucked = on
        params.width = if (on) screen.dp(TUCK_W_DP) else total
        params.height = if (on) screen.dp(TUCK_H_DP) else total
        val size = screen.dp(if (on) TUCK_ICON_DP else ICON_DP)
        val side = if (left) Gravity.RIGHT else Gravity.LEFT
        for (v in listOf(icon, ring)) {
            v.layoutParams = FrameLayout.LayoutParams(size, size, if (on) side or Gravity.CENTER_VERTICAL else Gravity.CENTER)
        }
        showBadge()
    }

    private fun box(p: OverlayPrefs): OverlayGeometry.Box {
        val (sw, sh) = screen.size()
        return screen.safe(p.at(sw, sh).run { OverlayGeometry.fromFraction(bubbleX, bubbleY, total, total, sw, sh) })
    }

    private companion object {
        const val ICON_DP = 52

        /** 우리 앱 위에서 숨긴 버블: 누를 수 있는 높이(48)는 지키고, 화면 가장자리의 여백만큼만 차지한다 */
        const val TUCK_ICON_DP = 40
        const val TUCK_W_DP = 24
        const val TUCK_H_DP = 48

        /** 비켜 둘 때 패널과의 틈 */
        const val GAP_DP = 8

        /** 패널에 겹칠 수밖에 없을 때 비울 위·아래 줄 높이 */
        const val BAR_DP = 64
    }
}
