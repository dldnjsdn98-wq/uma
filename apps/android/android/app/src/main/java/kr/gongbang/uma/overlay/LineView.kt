package kr.gongbang.uma.overlay

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kr.gongbang.uma.R

/** 버블 옆 한 줄의 뷰: 짧은 글 한 줄, 있으면 그 아래 까닭 두 줄까지. 자리와 때는 BubbleLineWindow가 정한다 */
internal class LineView(ctx: Context, private val screen: OverlayScreen) : LinearLayout(ctx) {
    private val title = TextView(ctx).apply {
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
    }
    private val detail = TextView(ctx).apply {
        maxLines = DETAIL_LINES
        ellipsize = TextUtils.TruncateAt.END
    }

    init {
        orientation = VERTICAL
        setPadding(screen.dp(10), screen.dp(6), screen.dp(10), screen.dp(6))
        for (v in listOf(title, detail)) addView(v, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT))
        // 화면 읽기 프로그램이 게임 대신 이 창을 읽지 않게
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }

    /** 지금 테마의 색([colors]) */
    fun paint(colors: Context) {
        val text = ContextCompat.getColor(colors, R.color.overlay_line_text)
        title.setTextColor(text)
        detail.setTextColor(text)
        background = GradientDrawable().apply {
            cornerRadius = screen.dp(8).toFloat()
            setColor(ContextCompat.getColor(colors, R.color.overlay_panel))
            setStroke(screen.dp(2), ContextCompat.getColor(colors, R.color.overlay_outline_advice))
        }
    }

    /**
     * 글자를 넣고 지금 기기의 글자 크기로 잰다. room = 쓸 수 있는 폭(px). 까닭이 있으면 글자를 키운 만큼 폭도 넓히고,
     * 그래도 두 줄에 들지 않으면 잘리지 않게 까닭의 글자를 보통 크기까지 줄인다.
     */
    fun fit(text: String, why: String?, room: Int) {
        title.text = text
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, TITLE_SP)
        title.typeface = if (why == null) Typeface.DEFAULT else Typeface.DEFAULT_BOLD
        detail.visibility = if (why == null) GONE else VISIBLE
        val width = screen.dp(MAX_W_DP)
        if (why == null) return measureIn(min(room, width))
        val one = resources.displayMetrics.density * DETAIL_SP
        val full = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, DETAIL_SP, resources.displayMetrics)
        val wide = min(room, (width * max(1f, full / one)).toInt())
        detail.text = keepWords(why)
        var size = full
        while (true) {
            detail.setTextSize(TypedValue.COMPLEX_UNIT_PX, size)
            measureIn(wide)
            if (size <= one || !cut()) break
            size = max(one, size * 0.92f)
        }
        // 줄이 바뀌면 상자가 쓸 수 있는 폭을 다 차지한다: 가장 긴 줄에 맞춰 좁힌다(덜 가리고 자리를 찾기 쉽게)
        val l = detail.layout ?: return
        val longest = (0 until l.lineCount).maxOf { ceil(l.getLineWidth(it)).toInt() }
        val tight = max(longest, title.measuredWidth) + paddingLeft + paddingRight
        if (l.lineCount < 2 || tight >= measuredWidth) return
        measureIn(tight)
        if (cut()) measureIn(wide)
    }

    private fun measureIn(width: Int) = measure(
        MeasureSpec.makeMeasureSpec(width.coerceAtLeast(1), MeasureSpec.AT_MOST),
        MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED),
    )

    private fun cut(): Boolean {
        val l = detail.layout ?: return false
        return l.lineCount > DETAIL_LINES || l.getEllipsisCount(l.lineCount - 1) > 0
    }

    private companion object {
        const val TITLE_SP = 13f
        const val DETAIL_SP = 12f
        const val DETAIL_LINES = 2
        const val MAX_W_DP = 280
    }
}
