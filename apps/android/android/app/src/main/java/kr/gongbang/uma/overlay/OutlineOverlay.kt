package kr.gongbang.uma.overlay

import android.content.ComponentCallbacks
import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import kr.gongbang.uma.R
import kr.gongbang.uma.capture.CaptureSession
import kr.gongbang.uma.capture.CaptureView
import kr.gongbang.uma.realScreenSize

/**
 * 게임 화면 위 테두리(TRN-12). 버블·패널과 따로 떠 있는 전체 화면 창 하나에 그린다. 메인 스레드에서만 쓴다([drawn] 읽기 제외).
 * - 터치는 모두 게임으로 간다: 창이 터치를 받지 않고(FLAG_NOT_TOUCHABLE), 불투명도를 시스템 한도 아래로 둔다(TouchOpacity).
 * - 화면이 회전하거나, 공유 중인 앱이 가려지거나, 캡처가 끝나면 스스로 지운다. 자리가 어긋난 테두리를 남기지 않는다.
 *   다시 그릴 수 있게 되면 [onLost]로 알리고, 무엇을 그릴지는 앱이 정한다(OutlineLoss).
 */
object OutlineOverlay {
    /** 지금 그려 둔 테두리(펼친 패널과 겹쳐 잠시 뺀 것도 담는다). 캡처 스레드가 프레임에서 지울 때 읽는다 */
    class Drawn(val shapes: List<OutlineShape>, val alpha: Float, val screenW: Int, val screenH: Int)

    @Volatile
    var drawn: Drawn? = null
        private set

    private class Live(val app: Context, val wm: WindowManager, val view: OutlineView, val params: WindowManager.LayoutParams)

    private val main = Handler(Looper.getMainLooper())
    private var live: Live? = null
    private var app: Context? = null
    private val loss = OutlineLoss()

    /** 스스로 지운 뒤 다시 그릴 수 있게 됐을 때(메인 스레드). OverlayPlugin이 정한다 */
    @Volatile
    var onLost: (() -> Unit)? = null

    /** 테두리 전체를 바꾼다. 빈 목록이면 지운다. 그리지 못하면(권한 없음·캡처 중 아님·화면이 바뀜·화면에 드는 것이 없음) 남은 것도 지우고 false */
    fun set(ctx: Context, requests: List<OutlineRequest>): Boolean {
        app = ctx.applicationContext
        val view = if (requests.isEmpty()) null else drawableView(ctx.applicationContext)
        val drawnNow = requests.isEmpty() || (view != null && draw(ctx.applicationContext, view, requests))
        if (requests.isEmpty() || !drawnNow) remove()
        // 그릴 수 있는데 화면에 드는 것이 없으면 기다려도 달라지지 않는다: 다시 보내 달라고 알리지 않는다
        loss.requested(empty = requests.isEmpty() || view != null, drawn = drawnNow)
        return drawnNow
    }

    /** 지금 그릴 수 있는지: 인식 중이고, 권한이 있고, 우리 앱이 덮고 있지 않고, 마지막 프레임이 지금 화면 크기와 맞는다 */
    private fun drawableView(app: Context): CaptureView? {
        if (CaptureSession.appFront.covers) return null
        val view = CaptureSession.view ?: return null
        val screen = app.getSystemService(WindowManager::class.java).realScreenSize()
        // 앱 하나만 공유해 크기가 화면과 다르면(분할 화면 등) 그 앱이 화면 어디에 있는지 알 수 없다
        return view.takeIf { CaptureSession.running && Settings.canDrawOverlays(app) && screen == (it.screenW to it.screenH) }
    }

    /** 프레임을 보낼 때마다 캡처 스레드가 부른다: 잃은 테두리를 다시 그릴 수 있게 됐으면 앱에 알린다 */
    fun frameSent() {
        if (!loss.waiting) return
        main.post {
            val a = app ?: return@post
            if (loss.ready(canDraw = drawableView(a) != null)) onLost?.invoke()
        }
    }

    /** 하나라도 그렸으면 true */
    private fun draw(app: Context, view: CaptureView, requests: List<OutlineRequest>): Boolean {
        if (requests.none { view.toScreen(it.x, it.y, it.w, it.h) != null }) return false
        val wm = app.getSystemService(WindowManager::class.java)
        val l = live ?: open(app, wm)
        val shapes = requests.mapNotNull { r ->
            val color = when (r.tone) {
                OutlineTone.REQUIRED -> R.color.overlay_outline_required
                OutlineTone.TARGET -> R.color.overlay_outline_target
                OutlineTone.ADVICE -> R.color.overlay_outline_advice
            }
            val room = r.tag?.let { t -> view.toScreen(t[0], t[1], t[2], t[3]) }
            view.toScreen(r.x, r.y, r.w, r.h)?.let { l.view.shape(it, OverlayController.color(app, color), r.label, room) }
        }
        l.view.show(uncovered(shapes))
        drawn = Drawn(shapes, l.params.alpha, view.screenW, view.screenH)
        OverlayController.refreshPanelOpacity()
        return true
    }

    private fun uncovered(shapes: List<OutlineShape>) = OutlineShape.outside(shapes, OverlayController.occluders.panel)

    /** 패널을 펼치거나 접거나 옮겼다: 겹치는 테두리를 빼고, 비켜난 것은 다시 그린다. 앱에는 알리지 않는다 */
    fun panelMoved() {
        val shapes = drawn?.shapes ?: return
        live?.view?.show(uncovered(shapes))
    }

    /** 네이티브가 스스로 지운다(가려짐·회전·창을 잃음). 다시 그릴 수 있게 되면 앱에 알린다 */
    fun lose() {
        loss.lost(had = drawn != null)
        remove()
    }

    /** 인식이 끝났거나 앱 화면이 없어졌을 때: 지우고 알리지도 않는다 */
    fun clear() {
        loss.forget()
        remove()
    }

    private fun remove() {
        drawn = null
        val l = live ?: return
        live = null
        OverlayController.refreshPanelOpacity()
        CaptureSession.removeRunningListener(onRunning)
        l.app.unregisterComponentCallbacks(onConfig)
        try {
            l.wm.removeView(l.view)
        } catch (e: IllegalArgumentException) {
            // 시스템이 먼저 떼어 냈다
        }
    }

    private fun open(app: Context, wm: WindowManager): Live {
        val v = OutlineView(app)
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT,
        )
        params.gravity = Gravity.TOP or Gravity.START
        params.alpha = alphaNow(app)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // 상태 표시줄·노치 자리까지 덮어야 화면 좌표와 창 좌표가 같다
            params.fitInsetsTypes = 0
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        } else {
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        wm.addView(v, params)
        app.registerComponentCallbacks(onConfig)
        CaptureSession.addRunningListener(onRunning)
        return Live(app, wm, v, params).also { live = it }
    }

    private fun alphaNow(app: Context) = TouchOpacity.perWindow(TouchOpacity.limit(app), if (OverlayController.sharesTouches) 2 else 1)

    /** 클릭 통과 패널이나 버블 옆 한 줄이 생기거나 없어지면 불투명도를 다시 나눈다(합쳐서 한도를 넘지 않게) */
    fun refreshOpacity() {
        val l = live ?: return
        val alpha = alphaNow(l.app)
        if (alpha == l.params.alpha) return
        l.params.alpha = alpha
        try {
            l.wm.updateViewLayout(l.view, l.params)
        } catch (e: IllegalArgumentException) {
            lose() // 시스템이 창을 먼저 떼어 냈다
            return
        }
        drawn = drawn?.let { Drawn(it.shapes, alpha, it.screenW, it.screenH) }
    }

    private val onRunning: (Boolean) -> Unit = { running -> if (!running) main.post { clear() } }

    private val onConfig = object : ComponentCallbacks {
        override fun onConfigurationChanged(newConfig: Configuration) {
            main.post { lose() }
        }

        @Deprecated("Deprecated in Java")
        override fun onLowMemory() = Unit
    }
}

/** 테두리와 표시를 그리는 뷰. 좌표는 화면 px */
internal class OutlineView(ctx: Context) : View(ctx) {
    private var shapes: List<OutlineShape> = emptyList()
    private val density = resources.displayMetrics.density
    private val box = Paint()
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = LABEL_DP * density
        textAlign = Paint.Align.CENTER
        isFakeBoldText = true
    }
    private val origin = IntArray(2)

    init {
        // 화면 읽기 프로그램이 게임 대신 이 창을 읽지 않게
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }

    fun shape(target: kr.gongbang.uma.capture.OverlayOcclusion.Box, color: Int, label: String, room: kr.gongbang.uma.capture.OverlayOcclusion.Box?): OutlineShape =
        OutlineShape.of(
            target,
            color,
            label,
            strokePx = px(2f),
            tagW = text.apply { textSize = LABEL_DP * density }.measureText(label).toInt() + px(8f),
            tagH = px(14f),
            room = room,
        )

    fun show(s: List<OutlineShape>) {
        if (s == shapes) return
        shapes = s
        invalidate()
    }

    private fun px(dp: Float) = (dp * density).toInt().coerceAtLeast(1)

    private companion object {
        const val LABEL_DP = 11
    }

    override fun onDraw(canvas: Canvas) {
        // 창이 화면 (0,0)에서 시작하지 않는 기기에서도 화면 좌표에 맞춘다
        getLocationOnScreen(origin)
        canvas.translate(-origin[0].toFloat(), -origin[1].toFloat())
        for (s in shapes) {
            box.color = s.color
            for (b in s.lines + s.tag) {
                canvas.drawRect(b.x.toFloat(), b.y.toFloat(), (b.x + b.w).toFloat(), (b.y + b.h).toFloat(), box)
            }
            // 표시 칸이 줄었으면 글자도 칸에 맞춘다
            text.textSize = LABEL_DP * density
            text.textSize *= minOf(1f, s.tag.h * 0.86f / text.textSize, s.tag.w * 0.92f / text.measureText(s.label).coerceAtLeast(1f))
            val mid = s.tag.y + s.tag.h / 2f - (text.ascent() + text.descent()) / 2f
            canvas.drawText(s.label, s.tag.x + s.tag.w / 2f, mid, text)
        }
    }
}
