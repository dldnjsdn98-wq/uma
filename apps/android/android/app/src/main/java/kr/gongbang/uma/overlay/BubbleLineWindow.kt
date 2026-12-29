package kr.gongbang.uma.overlay

import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.TextUtils
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import androidx.core.content.ContextCompat
import kotlin.math.min
import kr.gongbang.uma.R
import kr.gongbang.uma.capture.CaptureSession
import kr.gongbang.uma.capture.CaptureView
import kr.gongbang.uma.capture.OverlayOcclusion
import kr.gongbang.uma.isDevBuild

/**
 * 버블 옆 한 줄(T26). 터치는 받지 않고 게임으로 보낸다. 무엇을 보일지는 앱이, 어디에 둘지는 LinePlace가 정한다.
 * 언제 부를지는 OverlayController가 안다. [occluded] 읽기 말고는 메인 스레드에서만 쓴다.
 */
internal class BubbleLineWindow(
    private val app: Context,
    private val wm: WindowManager,
    private val screen: OverlayScreen,
    private val theme: OverlayTheme,
) {
    private val main = Handler(Looper.getMainLooper())
    private val line = LineText()

    /** 피할 자리(마지막 캡처 프레임 기준 0~1: x, y, w, h) */
    private var avoid: List<DoubleArray> = emptyList()

    /** 되도록 피할 자리(게임의 단추 이름, D393). 덮어도 접지 않는다 */
    private var soft: List<DoubleArray> = emptyList()
    private var view: TextView? = null
    private var params: WindowManager.LayoutParams? = null
    private var place: LinePlace.Place? = null

    val shown: Boolean get() = place != null

    /** 지금 화면 크기의 프레임을 아직 못 받아 피할 자리를 모른다. 다음 프레임이 오면 다시 놓는다(캡처 스레드가 읽는다) */
    @Volatile
    var waitingView = false
        private set

    /** 방금 있던 자리와 그 끝나는 때. 창을 없앤 뒤에도 앞서 찍힌 프레임이 늦게 온다 */
    private class Seen(val box: OverlayOcclusion.Box, val until: Long)

    @Volatile
    private var now: OverlayOcclusion.Box? = null

    @Volatile
    private var last: Seen? = null

    /** 프레임에 찍혔을 수 있는 자리(화면 좌표). 캡처 스레드가 읽는다 */
    fun occluded(at: Long): List<OverlayOcclusion.Box> = listOfNotNull(now, last?.takeIf { at < it.until }?.box)

    fun set(text: String?, avoid: List<DoubleArray>, soft: List<DoubleArray>) {
        if (text != line.text) stopFolding() // 새 글자는 처음부터 센다
        line.offer(text)
        this.avoid = avoid
        this.soft = soft
    }

    fun clear() {
        set(null, emptyList(), emptyList())
        remove()
    }

    /** 버블 옆에 놓는다. bubble이 null이면(패널이 펼쳐짐, 우리 앱이 앞에 있음) 글자는 기억한 채 숨긴다 */
    fun refresh(bubble: OverlayGeometry.Box?) {
        at = bubble
        main.removeCallbacks(again)
        val text = line.text
        if (text == null || bubble == null) {
            remove()
            return
        }
        val wasFolded = line.shown == null
        val v = view ?: create()
        v.text = text
        paint(v)
        val (sw, sh) = screen.size()
        val i = screen.insets()
        val margin = screen.dp(GAP_DP)
        val room = min(sw - i.left - i.right - 2 * margin, screen.dp(MAX_W_DP)).coerceAtLeast(1)
        v.measure(
            View.MeasureSpec.makeMeasureSpec(room, View.MeasureSpec.AT_MOST),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
        )
        val cv = CaptureSession.view?.takeIf { it.screenW == sw && it.screenH == sh }
        waitingView = cv == null && (avoid.isNotEmpty() || soft.isNotEmpty())
        val p = LinePlace.of(
            screen.safe(bubble),
            v.measuredWidth,
            v.measuredHeight,
            onScreen(cv, avoid),
            sw,
            sh,
            i,
            margin,
            place?.side,
            onScreen(cv, soft),
        )
        // 접힌 뒤에는 읽는 자리를 아는 때만 비었는지 안다
        if (!line.recheck(free = !p.covers && !waitingView && avoid.isNotEmpty(), SystemClock.elapsedRealtime())) {
            if (!p.covers) main.postDelayed(again, LineText.BACK_MS)
            return
        }
        if (wasFolded) diag("back side=${p.side}")
        show(v, p)
    }

    private fun onScreen(cv: CaptureView?, areas: List<DoubleArray>): List<OverlayGeometry.Box> =
        areas.mapNotNull { a -> cv?.toScreen(a[0], a[1], a[2], a[3])?.let { OverlayGeometry.Box(it.x, it.y, it.w, it.h) } }

    private fun create() = TextView(app).apply {
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
        gravity = Gravity.CENTER_VERTICAL
        setPadding(screen.dp(10), screen.dp(6), screen.dp(10), screen.dp(6))
        // 화면 읽기 프로그램이 게임 대신 이 창을 읽지 않게
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    /** 지금 테마의 색과 지금 기기의 글자 크기 */
    private fun paint(v: TextView) {
        val colors = theme.context()
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, TEXT_SP)
        v.setTextColor(ContextCompat.getColor(colors, R.color.overlay_line_text))
        v.background = GradientDrawable().apply {
            cornerRadius = screen.dp(8).toFloat()
            setColor(ContextCompat.getColor(colors, R.color.overlay_panel))
            setStroke(screen.dp(2), ContextCompat.getColor(colors, R.color.overlay_outline_advice))
        }
    }

    private fun show(v: TextView, p: LinePlace.Place) {
        val b = p.box
        now?.let { if (it != b.occlusion()) leave(it) }
        now = b.occlusion() // 창보다 먼저: 새 자리가 찍힌 프레임을 놓치지 않는다
        val lp = params
        try {
            if (lp == null) {
                val fresh = screen.windowParams(b.x, b.y, b.w, b.h)
                fresh.flags = fresh.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                fresh.alpha = alphaNow()
                wm.addView(v, fresh)
                view = v
                params = fresh
            } else {
                lp.x = b.x
                lp.y = b.y
                lp.width = b.w
                lp.height = b.h
                lp.alpha = alphaNow()
                wm.updateViewLayout(v, lp)
            }
        } catch (e: RuntimeException) {
            // 그사이 권한이 꺼졌거나 시스템이 창을 먼저 떼어 냈다
            Log.w("UmaOverlay", "bubble line", e)
            remove()
            return
        }
        if (!p.covers) {
            stopFolding()
        } else if (!folding) {
            folding = true
            main.postDelayed(fold, FOLD_MS)
        }
        place = p
    }

    /** 마지막으로 받은 버블 자리 */
    private var at: OverlayGeometry.Box? = null

    /** 접힌 채 덮지 않는 자리가 생겼다. 조금 뒤에도 그대로면 다시 편다 */
    private val again = Runnable {
        refresh(at)
        OutlineOverlay.refreshOpacity()
    }

    /** 다음 점검에서 접힘과 되돌아옴을 본다(개발용만). 글자는 적지 않는다 */
    private fun diag(what: String) {
        if (app.isDevBuild) Log.i("UmaCapture", "line $what avoid=${avoid.size}")
    }

    /** 접을 때를 세는 중인지. 버블을 끌어도 다시 세지 않는다 */
    private var folding = false

    private fun stopFolding() {
        folding = false
        main.removeCallbacks(fold)
    }

    /** 읽는 자리를 덮은 채 두지 않는다 */
    private val fold = Runnable {
        line.fold()
        diag("fold side=${place?.side}")
        remove()
        OutlineOverlay.refreshOpacity()
    }

    /** 테두리 창과 겹치면 불투명도를 나눠 갖는다 */
    private fun alphaNow() = TouchOpacity.perWindow(TouchOpacity.limit(app), if (OutlineOverlay.drawn != null) 2 else 1)

    fun refreshOpacity() {
        val lp = params ?: return
        val alpha = alphaNow()
        if (lp.alpha == alpha) return
        lp.alpha = alpha
        try {
            wm.updateViewLayout(view, lp)
        } catch (e: IllegalArgumentException) {
            remove()
        }
    }

    private fun leave(b: OverlayOcclusion.Box) {
        last = Seen(b, SystemClock.elapsedRealtime() + FrameHold.SETTLE_MS)
    }

    private fun remove() {
        stopFolding()
        waitingView = false
        place = null
        params = null
        now?.let(::leave)
        now = null
        val v = view ?: return
        view = null
        try {
            wm.removeViewImmediate(v)
        } catch (e: IllegalArgumentException) {
            // 시스템이 먼저 떼어 냈다
        }
    }

    private fun OverlayGeometry.Box.occlusion() = OverlayOcclusion.Box(x, y, w, h)

    private companion object {
        const val TEXT_SP = 13f
        const val GAP_DP = 6
        const val MAX_W_DP = 280

        /** 어디에 두어도 읽는 자리를 덮을 때 보이는 시간 */
        const val FOLD_MS = 4000L
    }
}
