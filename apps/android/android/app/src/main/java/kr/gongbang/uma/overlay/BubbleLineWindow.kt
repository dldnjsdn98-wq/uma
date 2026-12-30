package kr.gongbang.uma.overlay

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.WindowManager
import kr.gongbang.uma.capture.CaptureSession
import kr.gongbang.uma.capture.CaptureView
import kr.gongbang.uma.capture.OverlayOcclusion
import kr.gongbang.uma.isDevBuild

/**
 * 버블 옆 한 줄(T26)과 그 아래의 까닭(D403). 터치는 받지 않고 게임으로 보낸다. 무엇을 보일지는 앱이, 어디에 둘지는 LinePlace가 정한다.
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
    private val detail = LineDetail()

    /** 둘째 줄에 적을 까닭 */
    private var why: String? = null

    /** 피할 자리(마지막 캡처 프레임 기준 0~1: x, y, w, h) */
    private var avoid: List<DoubleArray> = emptyList()

    /** 되도록 피할 자리(게임의 단추 이름, D393). 덮어도 접지 않는다 */
    private var soft: List<DoubleArray> = emptyList()
    private var view: LineView? = null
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

    fun set(text: String?, why: String?, avoid: List<DoubleArray>, soft: List<DoubleArray>) {
        if (text != line.text) {
            stopFolding() // 새 글자는 처음부터 센다
            detail.reset()
        }
        if (why == null) detail.reset()
        this.why = why
        line.offer(text)
        this.avoid = avoid
        this.soft = soft
    }

    fun clear() {
        set(null, null, emptyList(), emptyList())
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
        val wasDetailed = place != null && detail.shown
        val v = view ?: LineView(app, screen)
        v.paint(theme.context())
        val (sw, sh) = screen.size()
        val i = screen.insets()
        val margin = screen.dp(GAP_DP)
        val room = sw - i.left - i.right - 2 * margin
        val cv = CaptureSession.view?.takeIf { it.screenW == sw && it.screenH == sh }
        waitingView = cv == null && (avoid.isNotEmpty() || soft.isNotEmpty())
        val known = !waitingView && avoid.isNotEmpty()
        val read = onScreen(cv, avoid)
        val shun = onScreen(cv, soft)
        val time = SystemClock.elapsedRealtime()
        fun placed(why: String?, now: LinePlace.Side?): LinePlace.Place {
            v.fit(text, why, room)
            return LinePlace.of(screen.safe(bubble), v.measuredWidth, v.measuredHeight, read, sw, sh, i, margin, now, shun)
        }
        // 까닭까지 적은 큰 상자부터 재고, 버블 옆에도 가장자리에도 둘 자리가 없으면 짧은 한 줄로
        val held = place?.box?.takeIf { wasDetailed && slidFrom != null }
        val big = why?.let { placed(it, place?.side.takeIf { wasDetailed && held == null }) }?.let { near ->
            val box = near.box
            val slid = { LinePlace.slid(screen.safe(bubble), box.w, box.h, read, shun, sw, sh, i, margin, held) }
            // 버블이 그대로면 밀어 둔 자리를 지킨다: 버블 옆이 비었다 막혔다 해도 오가지 않는다
            val stay = if (held != null && slidFrom == bubble) slid()?.takeIf { it.box.y == held.y } else null
            val far = stay ?: if (known && !LinePlace.roomy(box, read, shun, wasDetailed && held == null)) slid() else null
            slidFrom = bubble.takeIf { far != null }
            far ?: near
        }
        val roomy = if (big != null && known) slidFrom != null || LinePlace.roomy(big.box, read, shun, wasDetailed) else null
        val p = if (detail.recheck(roomy, time) && big != null) big else placed(null, place?.side)
        // 접힌 뒤에는 읽는 자리를 아는 때만 비었는지 안다
        val open = line.recheck(free = !p.covers && known, time)
        if (detail.waiting || (!open && !p.covers)) main.postDelayed(again, LineText.BACK_MS)
        if (!open) return
        if (wasFolded) {
            diag("back side=${p.side}")
        } else if (wasDetailed != detail.shown && why != null) {
            diag("size side=${p.side}")
        }
        show(v, p)
    }

    private fun onScreen(cv: CaptureView?, areas: List<DoubleArray>): List<OverlayGeometry.Box> =
        areas.mapNotNull { a -> cv?.toScreen(a[0], a[1], a[2], a[3])?.let { OverlayGeometry.Box(it.x, it.y, it.w, it.h) } }

    private fun show(v: LineView, p: LinePlace.Place) {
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

    /** 까닭 상자를 버블에서 떨어진 자리로 밀었으면 그때의 버블 자리 */
    private var slidFrom: OverlayGeometry.Box? = null

    /** 접힌 글자나 뺀 까닭을 다시 보일 자리가 생겼다. 조금 뒤에도 그대로면 되돌린다 */
    private val again = Runnable {
        refresh(at)
        OutlineOverlay.refreshOpacity()
    }

    /** 다음 점검에서 접힘과 되돌아옴을 본다(개발용만). 글자는 적지 않는다 */
    private fun diag(what: String) {
        if (app.isDevBuild) Log.i("UmaCapture", "line $what${if (slidFrom != null && detail.shown) " slid=1" else ""} detail=${if (detail.shown) 1 else 0} avoid=${avoid.size}")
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
        const val GAP_DP = 6

        /** 어디에 두어도 읽는 자리를 덮을 때 보이는 시간 */
        const val FOLD_MS = 4000L
    }
}
