package kr.gongbang.uma.overlay

import android.annotation.SuppressLint
import android.content.ComponentCallbacks
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import kr.gongbang.uma.MainActivity
import kr.gongbang.uma.R
import org.json.JSONObject

/**
 * 게임 위에 떠 있는 버블(배지) + 접이식 패널(작은 WebView). "다른 앱 위에 표시" 권한이 있어야 한다.
 * - 버블: 끌어서 옮기고(놓으면 가장자리에 붙음), 누르면 패널을 펼치거나 접는다.
 * - 패널: 위쪽 손잡이로 옮기고 오른쪽 아래 손잡이로 크기를 바꾼다. 투명도 조절.
 * - 위치·크기·투명도는 OverlayPrefs에 화면 비율로 기억하고, 화면이 회전하면 화면 안으로 다시 맞춘다.
 * - 패널 WebView는 APK 안 공용 번들(overlay.html)만 연다. 다른 주소로의 이동·요청은 막는다.
 * 패널은 게임 입력을 가로채지 않는다(포커스를 받지 않음, 패널 밖 터치는 게임으로 간다).
 */
@SuppressLint("ClickableViewAccessibility")
object OverlayController {
    private const val ORIGIN = "https://appassets.androidplatform.net"
    private const val PANEL_URL = "$ORIGIN/assets/public/overlay.html"

    /** 패널 위 여백(손잡이 줄). 바탕색만 있어 프레임에 패널이 찍혔는지 보는 자리 */
    private const val PANEL_TOP_MARGIN_DP = 14

    private val main = Handler(Looper.getMainLooper())
    private var app: Context? = null
    private var prefs: OverlayPrefs? = null
    private var wm: WindowManager? = null

    private var bubble: FrameLayout? = null
    private var bubbleBg: GradientDrawable? = null
    private var bubbleIcon: ImageView? = null
    private var badge: TextView? = null
    private var bubbleParams: WindowManager.LayoutParams? = null
    private var panel: FrameLayout? = null
    private var panelParams: WindowManager.LayoutParams? = null
    private var web: WebView? = null
    private var reply: JavaScriptReplyProxy? = null
    private var expanded = false

    /** 패널 → 앱 메시지(JSON 문자열). OverlayPlugin이 정한다 */
    @Volatile
    var onPanelMessage: ((String) -> Unit)? = null

    /** 버블·패널 상태가 바뀔 때(OverlayPlugin이 JS로 알린다) */
    @Volatile
    var onStateChange: (() -> Unit)? = null

    private var clickThrough = false
    val isClickThrough: Boolean get() = clickThrough

    /** 상태 변화를 듣는 쪽(OverlayPlugin 말고도: 캡처 서비스의 상시 알림이 [버블 띄우기]를 보였다 숨긴다) */
    private val stateListeners = java.util.concurrent.CopyOnWriteArraySet<() -> Unit>()

    fun addStateListener(l: () -> Unit) {
        stateListeners.add(l)
    }

    fun removeStateListener(l: () -> Unit) {
        stateListeners.remove(l)
    }

    /**
     * 지금 화면에 떠 있는 버블·패널 사각형(화면 좌표). 캡처 서비스(다른 스레드)가 프레임에 찍힌 우리 오버레이를
     * 판정에서 빼는 데 쓴다(전체 화면 공유). 위치·크기·열림이 바뀔 때마다 새로 만든다.
     */
    data class Occluders(
        val bubble: kr.gongbang.uma.capture.OverlayOcclusion.Box?,
        val panel: kr.gongbang.uma.capture.OverlayOcclusion.Box?,
        /** 패널 바탕색(ARGB)과 위 여백(px) — 프레임에 패널이 찍혔는지 볼 때 */
        val panelColor: Int,
        val panelMarginPx: Int,
    )

    @Volatile
    var occluders = Occluders(null, null, 0, 0)
        private set

    private fun snapshotOccluders() {
        fun box(p: WindowManager.LayoutParams?) = p?.let { kr.gongbang.uma.capture.OverlayOcclusion.Box(it.x, it.y, it.width, it.height) }
        val a = app
        occluders = Occluders(
            bubble = if (bubble != null) box(bubbleParams) else null,
            panel = if (expanded && panel != null) box(panelParams) else null,
            panelColor = if (a != null) ContextCompat.getColor(a, R.color.overlay_panel) else 0,
            panelMarginPx = if (a != null) dp(PANEL_TOP_MARGIN_DP) else 0,
        )
    }

    private fun updateLayout(v: View, p: WindowManager.LayoutParams) {
        wm?.updateViewLayout(v, p)
        snapshotOccluders()
    }

    private fun changed() {
        snapshotOccluders()
        onStateChange?.invoke()
        stateListeners.forEach { it() }
        // 패널(T15 오버레이)의 클릭 통과 단추가 지금 상태를 보이게 한다
        postToPanel(JSONObject().put("type", "state").put("open", shown).put("clickThrough", clickThrough).toString())
    }

    /**
     * 클릭 통과: 패널이 터치를 받지 않고 모두 게임으로 보낸다(FLAG_NOT_TOUCHABLE). 버블은 계속 눌러 접을 수 있다.
     */
    fun setClickThrough(on: Boolean, fromBubble: Boolean = false) {
        val was = clickThrough
        clickThrough = on
        styleBubble()
        if (on != was) announceClickThrough(on, fromBubble)
        val v = panel ?: return changed()
        val pp = panelParams ?: return changed()
        pp.flags = if (on) {
            pp.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        } else {
            pp.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE.inv()
        }
        updateLayout(v, pp)
        changed()
    }

    /** 버블 겉모습: 클릭 통과 중이면 강조색 테두리를 두르고 아이콘을 흐리게(패널을 누를 수 없다는 표시) */
    private fun styleBubble() {
        val a = app ?: return
        val bg = bubbleBg ?: return
        val s = ClickThroughUi.bubble(clickThrough)
        bg.setStroke(dp(s.ringDp), ContextCompat.getColor(a, R.color.overlay_clickthrough))
        bubbleIcon?.alpha = s.iconAlpha
        bubbleIcon?.contentDescription = a.getString(
            if (clickThrough) R.string.overlay_bubble_clickthrough else R.string.overlay_bubble,
        )
    }

    /** 처음 켤 때는 끄는 방법을, 버블로 바꿀 때는 지금 상태를 짧게 알린다 */
    private fun announceClickThrough(on: Boolean, fromBubble: Boolean) {
        val a = app ?: return
        val p = prefs ?: return
        val msg = ClickThroughUi.toast(on, fromBubble, p.clickThroughHintShown) ?: return
        if (msg == ClickThroughUi.Toast.HOW_TO_OFF) p.clickThroughHintShown = true
        val res = when (msg) {
            ClickThroughUi.Toast.HOW_TO_OFF -> R.string.overlay_clickthrough_hint
            ClickThroughUi.Toast.TURNED_ON -> R.string.overlay_clickthrough_on
            ClickThroughUi.Toast.TURNED_OFF -> R.string.overlay_clickthrough_off
        }
        android.widget.Toast.makeText(a, res, android.widget.Toast.LENGTH_SHORT).show()
    }

    val shown: Boolean get() = bubble != null
    val isExpanded: Boolean get() = expanded

    fun permitted(ctx: Context): Boolean = Settings.canDrawOverlays(ctx)

    private val rotation = object : ComponentCallbacks {
        override fun onConfigurationChanged(newConfig: Configuration) {
            main.post { relayout() }
        }

        @Deprecated("Deprecated in Java")
        override fun onLowMemory() = Unit
    }

    private fun init(ctx: Context) {
        if (app != null) return
        val a = ctx.applicationContext
        app = a
        prefs = OverlayPrefs(a)
        wm = a.getSystemService(WindowManager::class.java)
    }

    private fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), app!!.resources.displayMetrics).toInt()

    private fun screen(): Pair<Int, Int> {
        val w = wm!!
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val b = w.currentWindowMetrics.bounds
            b.width() to b.height()
        } else {
            val m = android.util.DisplayMetrics()
            @Suppress("DEPRECATION")
            w.defaultDisplay.getRealMetrics(m)
            m.widthPixels to m.heightPixels
        }
    }

    /** 시스템 막대·노치 두께(보이지 않을 때도 자리를 비운다: 몰입 모드 게임에서도 노치를 덮지 않게) */
    private fun insets(): OverlayGeometry.Insets {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return OverlayGeometry.Insets()
        val i = wm!!.currentWindowMetrics.windowInsets.getInsetsIgnoringVisibility(
            WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout(),
        )
        return OverlayGeometry.Insets(i.left, i.top, i.right, i.bottom)
    }

    /** 안전 영역 안으로 */
    private fun safe(b: OverlayGeometry.Box): OverlayGeometry.Box {
        val (sw, sh) = screen()
        return OverlayGeometry.inset(b, sw, sh, insets())
    }

    private fun overlayParams(w: Int, h: Int) = WindowManager.LayoutParams(
        w,
        h,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
        PixelFormat.TRANSLUCENT,
    ).apply { gravity = Gravity.TOP or Gravity.START }

    /** 버블을 띄운다. 권한이 없으면 false */
    fun show(ctx: Context): Boolean {
        init(ctx)
        val a = app!!
        if (!permitted(a)) return false
        if (bubble != null) return true
        val size = dp(52)
        val root = FrameLayout(a)
        val iconBg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(ContextCompat.getColor(a, R.color.overlay_bubble))
        }
        val icon = ImageView(a).apply {
            setImageResource(R.mipmap.ic_launcher_round)
            background = iconBg
            elevation = dp(4).toFloat()
            contentDescription = a.getString(R.string.overlay_bubble)
        }
        root.addView(icon, FrameLayout.LayoutParams(size, size, Gravity.CENTER))
        val b = TextView(a).apply {
            visibility = View.GONE
            setTextColor(ContextCompat.getColor(a, R.color.overlay_badge_text))
            textSize = 11f
            gravity = Gravity.CENTER
            minWidth = dp(18)
            setPadding(dp(4), 0, dp(4), 0)
            background = GradientDrawable().apply {
                cornerRadius = dp(9).toFloat()
                setColor(ContextCompat.getColor(a, R.color.overlay_badge))
            }
            elevation = dp(6).toFloat()
        }
        root.addView(b, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, dp(18), Gravity.TOP or Gravity.END))
        val total = size + dp(8)
        val (sw, sh) = screen()
        val p = prefs!!
        val box = safe(OverlayGeometry.fromFraction(p.bubbleX, p.bubbleY, total, total, sw, sh))
        val params = overlayParams(total, total).apply {
            x = box.x
            y = box.y
        }
        root.setOnTouchListener(bubbleDrag(params))
        root.addOnAttachStateChangeListener(
            object : View.OnAttachStateChangeListener {
                override fun onViewAttachedToWindow(v: View) = Unit

                override fun onViewDetachedFromWindow(v: View) {
                    // hide()가 아닌데 떨어졌으면(시스템이 떼어 냄) 참조를 버리고 상태를 알린다.
                    // hide()는 removeView 뒤 bubble을 비우므로, 다음 차례에 확인하면 둘을 가를 수 있다.
                    main.post {
                        if (bubble === v) {
                            dropDetached()
                            changed()
                        }
                    }
                }
            },
        )
        wm!!.addView(root, params)
        bubble = root
        badge = b
        bubbleParams = params
        bubbleBg = iconBg
        bubbleIcon = icon
        styleBubble()
        a.registerComponentCallbacks(rotation)
        changed()
        return true
    }

    /** 이미 떨어진 창이면 removeView가 예외를 던진다: 무시한다 */
    private fun safeRemove(v: View) {
        try {
            wm?.removeView(v)
        } catch (e: IllegalArgumentException) {
            // 시스템이 먼저 떼어 냈다
        }
    }

    /** 시스템이 버블을 떼어 냈을 때(캡처 허락 창 등): 붙잡고 있던 참조를 버려 다음 show()가 새로 만들게 한다 */
    private fun dropDetached() {
        panel?.let { safeRemove(it) }
        web?.destroy()
        panel = null
        panelParams = null
        web = null
        reply = null
        expanded = false
        app?.unregisterComponentCallbacks(rotation)
        bubble = null
        bubbleBg = null
        bubbleIcon = null
        badge = null
        bubbleParams = null
    }

    fun hide() {
        val w = wm ?: return
        collapse()
        panel?.let { safeRemove(it) }
        web?.destroy()
        panel = null
        panelParams = null
        web = null
        reply = null
        bubble?.let {
            safeRemove(it)
            app?.unregisterComponentCallbacks(rotation)
        }
        val wasShown = bubble != null
        bubble = null
        bubbleBg = null
        bubbleIcon = null
        badge = null
        bubbleParams = null
        snapshotOccluders()
        if (wasShown) changed()
    }

    fun setBadge(text: String?) {
        val b = badge ?: return
        b.text = text ?: ""
        b.visibility = if (text.isNullOrEmpty()) View.GONE else View.VISIBLE
    }

    fun setOpacity(v: Float) {
        val o = v.coerceIn(0.3f, 1f)
        prefs?.opacity = o
        panel?.alpha = o
    }

    fun setExpanded(on: Boolean) {
        if (on) expand() else collapse()
    }

    private fun collapse() {
        val was = expanded
        expanded = false
        panel?.visibility = View.GONE
        if (was) changed()
    }

    private fun expand() {
        if (bubble == null) return
        expanded = true
        val existing = panel
        if (existing != null) {
            existing.visibility = View.VISIBLE
            relayout()
            changed()
            return
        }
        val a = app!!
        val p = prefs!!
        val (sw, sh) = screen()
        val (pw, ph) = OverlayGeometry.panelSize(p.panelW, p.panelH, sw, sh, dp(200))
        val box = safe(OverlayGeometry.fromFraction(p.panelX, p.panelY, pw, ph, sw, sh))
        val params = overlayParams(box.w, box.h).apply {
            x = box.x
            y = box.y
        }
        val root = FrameLayout(a).apply {
            alpha = p.opacity
            background = GradientDrawable().apply {
                cornerRadius = dp(12).toFloat()
                setColor(ContextCompat.getColor(a, R.color.overlay_panel))
            }
            clipToOutline = true
            elevation = dp(8).toFloat()
        }
        val w = createWebView(a)
        root.addView(w, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT).apply {
            topMargin = dp(PANEL_TOP_MARGIN_DP)
        })
        val grip = View(a).apply {
            background = GradientDrawable().apply {
                cornerRadius = dp(2).toFloat()
                setColor(ContextCompat.getColor(a, R.color.overlay_grip))
            }
            contentDescription = a.getString(R.string.overlay_move)
        }
        // 손잡이는 보이는 막대(36×4dp)보다 넓게 잡히도록 터치 영역을 둔다
        val gripArea = FrameLayout(a).apply { addView(grip, FrameLayout.LayoutParams(dp(36), dp(4), Gravity.CENTER)) }
        root.addView(gripArea, FrameLayout.LayoutParams(dp(96), dp(OverlayGeometry.GRIP_TOUCH_DP), Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        gripArea.setOnTouchListener(panelMove(params))
        excludeFromSystemGestures(gripArea)
        // 크기 손잡이: 보이는 빗금(20dp) + 48dp 터치 영역. 화면 가장자리의 시스템 뒤로가기 제스처가 끌기를 가로채지 않게 제외 영역으로 둔다
        val resize = FrameLayout(a).apply {
            contentDescription = a.getString(R.string.overlay_resize)
            addView(
                ImageView(a).apply {
                    setImageResource(R.drawable.ic_resize_handle)
                    setColorFilter(ContextCompat.getColor(a, R.color.overlay_grip))
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                },
                FrameLayout.LayoutParams(dp(20), dp(20), Gravity.BOTTOM or Gravity.END).apply {
                    marginEnd = dp(4)
                    bottomMargin = dp(4)
                },
            )
        }
        val handle = dp(OverlayGeometry.HANDLE_TOUCH_DP)
        root.addView(resize, FrameLayout.LayoutParams(handle, handle, Gravity.BOTTOM or Gravity.END))
        resize.setOnTouchListener(panelResize(params))
        excludeFromSystemGestures(resize)
        wm!!.addView(root, params)
        panel = root
        panelParams = params
        web = w
        if (clickThrough) setClickThrough(true) else changed()
    }

    /** 손잡이 영역에서는 시스템 제스처(가장자리 뒤로가기 등)를 받지 않는다(Android 10+) */
    private fun excludeFromSystemGestures(v: View) {
        v.addOnLayoutChangeListener { view, _, _, _, _, _, _, _, _ ->
            view.systemGestureExclusionRects = listOf(android.graphics.Rect(0, 0, view.width, view.height))
        }
    }

        @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(a: Context): WebView {
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(a))
            .build()
        val w = WebView(a)
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(false)
        }
        w.setBackgroundColor(0)
        w.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)
                    // 앱 번들 밖 요청은 모두 막는다(외부 접속 없음)
                    ?: WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(w, "UmaOverlayHost", setOf(ORIGIN)) { _, message, _, isMainFrame, proxy ->
                if (!isMainFrame) return@addWebMessageListener
                reply = proxy
                val data = message.data ?: return@addWebMessageListener
                handlePanelMessage(data)
            }
        }
        w.loadUrl(PANEL_URL)
        return w
    }

    private fun handlePanelMessage(json: String) {
        val type = try {
            JSONObject(json).optString("type")
        } catch (e: Exception) {
            return
        }
        when (type) {
            "open-app" -> openApp()
            "collapse" -> collapse()
            // 패널 WebView 콜백 안에서 그 WebView를 없애지 않도록 다음 차례에 닫는다
            "close" -> main.post { hide() }
            "click-through" -> setClickThrough(JSONObject(json).optBoolean("on", false))
            else -> onPanelMessage?.invoke(json)
        }
    }

    /** 앱 → 패널(패널이 먼저 'ready'를 보낸 뒤부터 전달된다) */
    fun postToPanel(json: String) {
        reply?.postMessage(json)
    }

    private fun openApp() {
        val a = app ?: return
        collapse()
        a.startActivity(
            Intent(a, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        )
    }

    /** 회전·화면 크기 변화: 기억한 비율로 다시 놓고 화면 안으로 맞춘다 */
    private fun relayout() {
        if (wm == null) return
        val p = prefs ?: return
        val (sw, sh) = screen()
        bubble?.let { v ->
            val bp = bubbleParams!!
            val box = safe(OverlayGeometry.fromFraction(p.bubbleX, p.bubbleY, bp.width, bp.height, sw, sh))
            bp.x = box.x
            bp.y = box.y
            updateLayout(v, bp)
        }
        panel?.let { v ->
            val pp = panelParams!!
            val (pw, ph) = OverlayGeometry.panelSize(p.panelW, p.panelH, sw, sh, dp(200))
            val box = safe(OverlayGeometry.fromFraction(p.panelX, p.panelY, pw, ph, sw, sh))
            pp.x = box.x
            pp.y = box.y
            pp.width = box.w
            pp.height = box.h
            updateLayout(v, pp)
        }
    }

    private fun bubbleDrag(params: WindowManager.LayoutParams) = object : View.OnTouchListener {
        private var startX = 0
        private var startY = 0
        private var downX = 0f
        private var downY = 0f
        private var dragging = false
        private var downAt = 0L

        override fun onTouch(v: View, e: MotionEvent): Boolean {
            val slop = ViewConfiguration.get(v.context).scaledTouchSlop.toFloat()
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
                    if (!dragging && !OverlayGeometry.isTap(dx, dy, slop)) dragging = true
                    if (dragging) {
                        params.x = startX + dx.toInt()
                        params.y = startY + dy.toInt()
                        updateLayout(v, params)
                    }
                }
                MotionEvent.ACTION_UP -> {
                    if (!dragging && e.eventTime - downAt >= ViewConfiguration.getLongPressTimeout()) {
                        // 길게 누르기: 클릭 통과 켜고 끄기(통과 중에는 패널을 누를 수 없으므로 버블로 끈다)
                        setClickThrough(!clickThrough, fromBubble = true)
                    } else if (!dragging) {
                        v.performClick()
                        setExpanded(!expanded)
                    } else {
                        val (sw, sh) = screen()
                        val box = safe(OverlayGeometry.snapToEdge(OverlayGeometry.Box(params.x, params.y, params.width, params.height), sw, sh))
                        params.x = box.x
                        params.y = box.y
                        updateLayout(v, params)
                        val (fx, fy) = OverlayGeometry.toFraction(box, sw, sh)
                        prefs?.bubbleX = fx
                        prefs?.bubbleY = fy
                    }
                }
            }
            return true
        }
    }

    private fun panelMove(params: WindowManager.LayoutParams) = object : View.OnTouchListener {
        private var startX = 0
        private var startY = 0
        private var downX = 0f
        private var downY = 0f

        override fun onTouch(v: View, e: MotionEvent): Boolean {
            val root = panel ?: return false
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    startX = params.x
                    startY = params.y
                    downX = e.rawX
                    downY = e.rawY
                }
                MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP -> {
                    val (sw, sh) = screen()
                    val box = safe(OverlayGeometry.clamp(
                        OverlayGeometry.Box(startX + (e.rawX - downX).toInt(), startY + (e.rawY - downY).toInt(), params.width, params.height),
                        sw,
                        sh,
                    ))
                    params.x = box.x
                    params.y = box.y
                    updateLayout(root, params)
                    if (e.actionMasked == MotionEvent.ACTION_UP) {
                        val (fx, fy) = OverlayGeometry.toFraction(box, sw, sh)
                        prefs?.panelX = fx
                        prefs?.panelY = fy
                    }
                }
            }
            return true
        }
    }

    private fun panelResize(params: WindowManager.LayoutParams) = object : View.OnTouchListener {
        private var startW = 0
        private var startH = 0
        private var downX = 0f
        private var downY = 0f

        override fun onTouch(v: View, e: MotionEvent): Boolean {
            val root = panel ?: return false
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    startW = params.width
                    startH = params.height
                    downX = e.rawX
                    downY = e.rawY
                }
                MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP -> {
                    val (sw, sh) = screen()
                    val i = insets()
                    // 안전 영역 오른쪽·아래 끝까지만 늘린다(왼쪽 위 모서리는 그대로)
                    val box = OverlayGeometry.resized(
                        OverlayGeometry.Box(params.x, params.y, startW, startH),
                        (e.rawX - downX).toInt(),
                        (e.rawY - downY).toInt(),
                        dp(200),
                        sw - i.right,
                        sh - i.bottom,
                    )
                    params.x = box.x
                    params.y = box.y
                    params.width = box.w
                    params.height = box.h
                    updateLayout(root, params)
                    if (e.actionMasked == MotionEvent.ACTION_UP) {
                        prefs?.panelW = box.w.toFloat() / sw
                        prefs?.panelH = box.h.toFloat() / sh
                        val (fx, fy) = OverlayGeometry.toFraction(box, sw, sh)
                        prefs?.panelX = fx
                        prefs?.panelY = fy
                    }
                }
            }
            return true
        }
    }

    /** "다른 앱 위에 표시" 설정 화면 */
    fun permissionIntent(ctx: Context): Intent =
        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${ctx.packageName}"))
}
