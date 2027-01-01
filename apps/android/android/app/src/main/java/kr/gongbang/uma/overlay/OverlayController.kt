package kr.gongbang.uma.overlay

import android.content.ComponentCallbacks
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.View
import android.view.WindowManager
import android.widget.Toast
import androidx.core.content.ContextCompat
import java.util.concurrent.CopyOnWriteArraySet
import kr.gongbang.uma.MainActivity
import kr.gongbang.uma.R
import kr.gongbang.uma.WebText
import kr.gongbang.uma.capture.CaptureSession
import kr.gongbang.uma.capture.OverlayOcclusion
import org.json.JSONObject

/**
 * 게임 위에 떠 있는 버블(배지) + 접이식 패널(작은 WebView). "다른 앱 위에 표시" 권한이 있어야 한다.
 * - 버블: 끌어서 옮기고(놓으면 가장자리에 붙음, 화면 아래 가운데 닫기 자리에 놓으면 닫힘), 누르면 패널을 펼치거나 접는다.
 *   늘 패널보다 위에 있고, 펼친 패널과 겹치면 옆으로 비켜 둔다(기억한 자리는 그대로, 접으면 되돌아간다).
 * - 패널: 위쪽 손잡이로 옮기고 오른쪽 아래 손잡이로 크기를 바꾼다. 투명도 조절.
 * - 한 줄(T26): 접혀 있을 때 버블 옆에 뜨는 추천. 터치를 받지 않는다(BubbleLineWindow).
 * - 위치·크기·투명도는 OverlayPrefs에 화면 비율로 기억하고, 화면이 회전하면 화면 안으로 다시 맞춘다.
 * 패널은 게임 입력을 가로채지 않는다(포커스를 받지 않음, 패널 밖 터치는 게임으로 간다).
 *
 * 여기는 창을 띄우고 없애는 상태와 알림만 맡는다. 뷰는 BubbleWindow·PanelWindow, WebView는 PanelWeb,
 * 끌기는 OverlayTouch, 화면 크기·안전 영역은 OverlayScreen. [occluders]·[hold] 읽기 말고는 모두 메인 스레드에서 쓴다.
 */
object OverlayController {
    /** 앱 컨텍스트에서 만든 것들(처음 show 때 한 번) */
    private class Env(val app: Context) {
        val prefs = OverlayPrefs(app)
        val wm: WindowManager = app.getSystemService(WindowManager::class.java)
        val screen = OverlayScreen(app, wm)
        val theme = OverlayTheme(app, prefs)
        val closeTarget = CloseTarget(app, wm, screen, theme)
        val line = BubbleLineWindow(app, wm, screen, theme)
    }

    private val main = Handler(Looper.getMainLooper())
    /** 캡처 스레드도 한 줄의 자리를 물으며 읽는다 */
    @Volatile
    private var env: Env? = null
    private var bubble: BubbleWindow? = null
    private var bubbleTouch: BubbleTouch? = null
    private var panel: PanelWindow? = null
    private var expanded = false
    private var clickThrough = false

    val shown: Boolean get() = bubble != null
    val isExpanded: Boolean get() = expanded
    val isClickThrough: Boolean get() = clickThrough

    /** 패널 → 앱 메시지(JSON 문자열). OverlayPlugin이 정한다 */
    @Volatile
    var onPanelMessage: ((String) -> Unit)? = null

    /** 버블·패널 상태가 바뀔 때(OverlayPlugin이 JS로 알린다) */
    @Volatile
    var onStateChange: (() -> Unit)? = null

    /** 상태 변화를 듣는 쪽(OverlayPlugin 말고도: 캡처 서비스의 상시 알림이 [버블 띄우기]를 보였다 숨긴다) */
    private val stateListeners = CopyOnWriteArraySet<() -> Unit>()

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
        val bubble: OverlayOcclusion.Box?,
        val panel: OverlayOcclusion.Box?,
        /** 패널 바탕색(ARGB)과 위 여백(px) — 프레임에 패널이 찍혔는지 볼 때 */
        val panelColor: Int,
        val panelMarginPx: Int,
        /** 화면에 보이는 패널의 진하기(창 불투명도 × 패널 투명도) */
        val panelAlpha: Float = 1f,
    )

    @Volatile
    var occluders = Occluders(null, null, 0, 0)
        private set

    /** 우리 창이 바뀌는 중에 찍힌 프레임을 캡처 서비스가 보내지 않게 한다 */
    val hold = FrameHold()

    private fun snapshotOccluders() {
        fun box(p: WindowManager.LayoutParams) = OverlayOcclusion.Box(p.x, p.y, p.width, p.height)
        val e = env
        occluders = Occluders(
            bubble = bubble?.let { box(it.params) },
            panel = if (expanded) panel?.let { box(it.params) } else null,
            panelColor = panel?.paintedColor ?: 0,
            panelMarginPx = e?.screen?.dp(PanelWindow.TOP_MARGIN_DP) ?: 0,
            panelAlpha = panel?.let { it.params.alpha * it.root.alpha } ?: 1f,
        )
        OutlineOverlay.panelMoved()
    }

    /** 바꾼 params를 떠 있는 창에 반영한다. 시스템이 창을 먼저 떼어 냈으면 넘어간다: detachWatcher가 곧 정리한다 */
    private fun updateLayout(v: View, p: WindowManager.LayoutParams) {
        try {
            env?.wm?.updateViewLayout(v, p)
        } catch (e: IllegalArgumentException) {
            return
        }
        snapshotOccluders()
    }

    /** 터치를 게임으로 보내는 창(클릭 통과 중인 패널, 버블 옆 한 줄)이 떠 있는지. 둘은 함께 뜨지 않는다 */
    val sharesTouches: Boolean get() = (clickThrough && expanded && panel != null) || env?.line?.shown == true

    /** 지금 앱 테마의 색 */
    fun color(ctx: Context, id: Int): Int {
        val app = ctx.applicationContext
        return ContextCompat.getColor((env?.theme ?: OverlayTheme(app, OverlayPrefs(app))).context(), id)
    }

    /**
     * 클릭 통과 중에만 패널 창을 시스템 한도 아래로 흐리게 한다(끄면 원래대로). 테두리 창(TRN-12)과 겹치면 불투명도가
     * 합쳐지므로 둘이 나눠 갖는다. 테두리가 생기거나 없어질 때 OutlineOverlay도 부른다.
     */
    fun refreshPanelOpacity() {
        val e = env ?: return
        e.line.refreshOpacity()
        val p = panel ?: return
        val alpha = when {
            !clickThrough -> 1f
            else -> TouchOpacity.perWindow(TouchOpacity.limit(e.app), if (OutlineOverlay.drawn != null) 2 else 1)
        }
        if (p.params.alpha == alpha) return
        p.params.alpha = alpha
        updateLayout(p.root, p.params)
    }

    private fun changed() {
        refreshPanelOpacity()
        OutlineOverlay.refreshOpacity()
        snapshotOccluders()
        onStateChange?.invoke()
        stateListeners.forEach { it() }
        postStateToPanel()
    }

    /** 패널(T15 오버레이)의 클릭 통과 단추와 안내 띠, 밝기가 지금 상태를 보이게 한다 */
    private fun postStateToPanel() {
        val e = env ?: return
        postToPanel(
            JSONObject().put("type", "state").put("open", shown).put("clickThrough", clickThrough).put("dark", e.theme.dark)
                .put("expanded", expanded).toString(),
        )
    }

    /** 앱 설정의 색 모드(system·light·dark). 버블이 없을 때도 기억해 다음에 띄울 때 쓴다 */
    fun setColorMode(ctx: Context, mode: String) {
        val prefs = env?.prefs ?: OverlayPrefs(ctx.applicationContext)
        if (prefs.colorMode == mode) return
        prefs.colorMode = mode
        repaint()
    }

    fun permitted(ctx: Context): Boolean = Settings.canDrawOverlays(ctx)

    /** "다른 앱 위에 표시" 설정 화면 */
    fun permissionIntent(ctx: Context): Intent =
        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${ctx.packageName}"))

    // --- 버블 ---

    /** 버블을 띄운다. 권한이 없으면 false */
    fun show(ctx: Context): Boolean {
        val e = env ?: Env(ctx.applicationContext).also { env = it }
        if (!permitted(e.app)) return false
        if (bubble != null) return true
        // 창 순서는 띄운 차례다. 빈 패널 창을 먼저 숨겨서 띄워, 펼친 패널이 버블을 덮지 않게 한다(덮으면 누를 수 없다)
        addPanel(e)
        val b = BubbleWindow(e.app, e.screen, e.theme, e.prefs)
        val touch = BubbleTouch(e.screen, b.params, e.prefs, bubbleActions(e, b))
        b.root.setOnTouchListener(touch)
        b.root.addOnAttachStateChangeListener(detachWatcher)
        e.wm.addView(b.root, b.params)
        bubble = b
        bubbleTouch = touch
        b.paint(clickThrough)
        b.setBadge(badge)
        e.app.registerComponentCallbacks(rotation)
        placeBubble() // 우리 앱 위에서 띄웠으면 비켜 둔다
        changed()
        return true
    }

    /**
     * 사용자가 부르지 않아도 띄우는 버블: 지금 공유가 이어질 때만. 끝난 것을 모르는 쪽이 늦게 부르면 [중지]로 내린 버블이 되살아난다(D493).
     * 알림의 [중지]와 같은 메인 스레드라 그 사이에 끼지 않는다
     */
    fun showWhileCapturing(ctx: Context): Boolean = CaptureSession.joinable && show(ctx)

    private fun bubbleActions(e: Env, b: BubbleWindow) = object : BubbleTouch.Actions {
        override fun dragStarted() {
            hold.dragStarted()
            dragScreen = e.screen.size()
            b.untuck()
            e.closeTarget.show()
        }

        override fun moved() {
            if (!b.root.isAttachedToWindow) return
            updateLayout(b.root, b.params)
            placeLine()
            e.closeTarget.track(b.params.run { OverlayGeometry.Box(x, y, width, height) }, b.root)
        }

        override fun dragEnded(released: Boolean): Boolean {
            val close = released && e.closeTarget.over
            e.closeTarget.hide()
            hold.dragEnded(SystemClock.elapsedRealtime())
            // 버블의 터치 콜백 안에서 그 창을 없애지 않도록 다음 차례에 닫는다
            if (close) main.post { if (bubble === b) closeByDrag(e) }
            // 놓은 자리를 기억한 뒤에 다시 비켜 둔다
            else if (CaptureSession.appFront.covers) main.post(::placeBubble)
            return close
        }

        override fun tapped() = setExpanded(!expanded)

        // 클릭 통과 켜고 끄기(통과 중에는 패널을 누를 수 없으므로 버블로 끈다)
        override fun longPressed() = setClickThrough(!clickThrough, fromBubble = true)
    }

    /** 패널의 [닫기]와 같다: 화면 인식은 계속된다. 인식 중에 처음이면 그렇다고 한 번 알린다 */
    private fun closeByDrag(e: Env) {
        hide()
        if (!CaptureSession.running || e.prefs.closeHintShown) return
        e.prefs.closeHintShown = true
        Toast.makeText(e.app, R.string.overlay_closed_hint, Toast.LENGTH_LONG).show()
    }

    private val detachWatcher = object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) = Unit

        override fun onViewDetachedFromWindow(v: View) {
            // hide()가 아닌데 떨어졌으면(시스템이 떼어 냄: 캡처 허락 창 등) 참조를 버려 다음 show()가 새로 만들게 하고 상태를 알린다.
            // hide()는 removeView 뒤 bubble을 비우므로, 다음 차례에 확인하면 둘을 가를 수 있다.
            main.post {
                if (bubble?.root === v) {
                    dropPanel()
                    expanded = false
                    forgetBubble()
                    clearLine()
                    changed()
                }
            }
        }
    }

    fun hide() {
        if (env == null) return
        expanded = false
        // 버블부터 없앤다: 패널을 접으며 버블이 기억한 자리로 되돌아가는 모습이 보이지 않게
        val b = bubble
        if (b != null) {
            safeRemove(b.root)
            forgetBubble()
        }
        dropPanel()
        clearLine()
        snapshotOccluders()
        if (b != null) changed()
    }

    /** 버블을 기억한 자리에, 펼친 패널과 겹치면 그 옆에 둔다. 끄는 중이면 손가락을 따라가게 둔다 */
    private fun placeBubble() {
        val e = env ?: return
        val b = bubble ?: return
        if (bubbleTouch?.dragging == true) return
        val open = if (expanded) panel?.params?.run { OverlayGeometry.Box(x, y, width, height) } else null
        b.place(e.prefs, open, aside = CaptureSession.appFront.covers)
        updateLayout(b.root, b.params)
        placeLine()
    }

    // --- 버블 옆 한 줄(T26) ---

    /** 한 줄을 바꾼다. null이면 지운다. 버블이 없거나 화면을 읽는 중이 아니면 보이지 않고 false */
    fun setLine(text: String?, avoid: List<DoubleArray>, soft: List<DoubleArray> = emptyList(), detail: String? = null): Boolean {
        val e = env
        if (text == null || e == null || bubble == null || !CaptureSession.running) {
            clearLine()
            return text == null
        }
        if (!watchingEnd) {
            watchingEnd = true
            CaptureSession.addRunningListener { on -> if (!on) main.post(::clearLine) }
        }
        e.line.set(text, detail, avoid, soft)
        placeLine()
        return true
    }

    /** 화면 공유가 끝나면 한 줄을 지운다(한 번만 건다) */
    private var watchingEnd = false

    /** 지우고 되살리지 않는다: 버블을 닫음, 공유가 끝남, 앱 화면이 없어짐 */
    fun clearLine() {
        env?.line?.clear()
        OutlineOverlay.refreshOpacity()
    }

    private fun placeLine() {
        val e = env ?: return
        val at = bubble?.takeUnless { expanded || CaptureSession.appFront.covers }?.params?.run { OverlayGeometry.Box(x, y, width, height) }
        e.line.refresh(at)
        OutlineOverlay.refreshOpacity()
    }

    /**
     * 우리 앱이 앞에 나오거나 뒤로 갔다.
     * 앱 화면 위에는 한 줄과 테두리를 보이지 않고(D393), 버블은 앱의 단추를 가리지 않게 가장자리에 작게 비켜 둔다.
     */
    fun appFrontChanged() {
        if (CaptureSession.appFront.covers) OutlineOverlay.lose()
        placeBubble()
    }

    /** 프레임에 찍혔을 수 있는 한 줄의 자리(화면 좌표). 캡처 스레드가 읽는다 */
    fun lineOccluded(now: Long): List<OverlayOcclusion.Box> = env?.line?.occluded(now).orEmpty()

    /** 프레임을 보낼 때마다 캡처 스레드가 부른다: 화면이 바뀐 뒤 첫 프레임이면 피할 자리를 다시 맞춘다 */
    fun frameSent() {
        if (env?.line?.waitingView == true) main.post(::placeLine)
    }

    private fun forgetBubble() {
        // 끌던 중이면 닫기 자리도 함께 없앤다
        bubbleTouch?.cancel()
        bubbleTouch = null
        env?.app?.unregisterComponentCallbacks(rotation)
        bubble = null
    }

    /** 이미 떨어진 창이면 removeView가 예외를 던진다: 무시한다 */
    private fun safeRemove(v: View) {
        try {
            env?.wm?.removeView(v)
        } catch (e: IllegalArgumentException) {
            // 시스템이 먼저 떼어 냈다
        }
    }

    /** 앱이 보낸 배지 글자. 앱은 바뀔 때만 보내므로, 버블을 다시 띄울 때 붙이려고 버블이 없을 때도 기억한다(D218) */
    private var badge: String? = null

    fun setBadge(text: String?) {
        badge = text
        bubble?.setBadge(text)
    }

    // --- 패널 ---

    fun setExpanded(on: Boolean) {
        if (on) expand() else collapse()
    }

    private fun collapse() {
        val was = expanded
        expanded = false
        panel?.root?.visibility = View.GONE
        if (was) {
            placeBubble()
            changed()
        }
    }

    private fun expand() {
        val e = env
        val p = panel
        if (e == null || bubble == null || p == null) return
        expanded = true
        if (p.web == null) p.attach(PanelWeb(e.app, ::handlePanelMessage, ::onPanelGone))
        p.root.visibility = View.VISIBLE
        placeWindows()
        changed()
    }

    private fun addPanel(e: Env) {
        dropPanel() // 앞서 버블을 띄우지 못해 남은 창이 있으면
        val p = PanelWindow(e.app, e.screen, e.theme, e.prefs)
        val attached = { panel != null }
        val update = { updateLayout(p.root, p.params) }
        p.grip.setOnTouchListener(PanelMoveTouch(e.screen, p.params, e.prefs, attached, update, ::placeBubble))
        p.resize.setOnTouchListener(PanelResizeTouch(e.screen, p.params, e.prefs, attached, update, ::placeBubble))
        p.root.visibility = View.GONE
        p.setTouchable(!clickThrough)
        e.wm.addView(p.root, p.params)
        panel = p
    }

    /** 패널 렌더러가 죽었다: WebView만 버리고 버블과 빈 창은 둔다. 다음에 펼칠 때 새로 만든다 */
    private fun onPanelGone(web: PanelWeb) {
        // 그 WebView의 콜백 안에서 없애지 않도록 다음 차례에. 그사이 새로 만든 패널은 건드리지 않는다
        main.post {
            if (panel?.web === web) {
                panel?.dropWeb()
                collapse()
            }
        }
    }

    private fun dropPanel() {
        panel?.let {
            safeRemove(it.root)
            it.dropWeb()
        }
        panel = null
    }

    fun setOpacity(v: Float) {
        val o = v.coerceIn(0.3f, 1f)
        env?.prefs?.opacity = o
        panel?.root?.alpha = o
        snapshotOccluders()
    }

    /** 앱 → 패널(패널이 먼저 'ready'를 보낸 뒤부터 전달된다) */
    fun postToPanel(json: String) {
        panel?.web?.post(json)
    }

    private fun handlePanelMessage(json: String) {
        val type = try {
            JSONObject(json).optString("type")
        } catch (e: Exception) {
            return
        }
        when (type) {
            // 새로 뜬 패널은 이제부터 받는다: 그 전에 보낸 상태는 닿지 않았으므로 다시 보낸다(D199). 내용은 앱이 보낸다
            "ready" -> {
                postStateToPanel()
                onPanelMessage?.invoke(json)
            }
            "open-app" -> openApp()
            "collapse" -> collapse()
            // 패널 WebView 콜백 안에서 그 WebView를 없애지 않도록 다음 차례에 닫는다
            "close" -> main.post { hide() }
            "click-through" -> setClickThrough(JSONObject(json).optBoolean("on", false))
            else -> onPanelMessage?.invoke(json)
        }
    }

    private fun openApp() {
        val a = env?.app ?: return
        collapse()
        a.startActivity(
            Intent(a, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        )
    }

    // --- 클릭 통과 ---

    /**
     * 클릭 통과: 패널이 터치를 받지 않고 모두 게임으로 보낸다(FLAG_NOT_TOUCHABLE). 버블은 계속 눌러 접을 수 있다.
     */
    fun setClickThrough(on: Boolean, fromBubble: Boolean = false) {
        val was = clickThrough
        clickThrough = on
        bubble?.style(on)
        if (on != was) announceClickThrough(on, fromBubble)
        panel?.let {
            it.setTouchable(!on)
            updateLayout(it.root, it.params)
        }
        changed()
    }

    /** 처음 켤 때는 끄는 방법을, 버블로 바꿀 때는 지금 상태를 짧게 알린다 */
    private fun announceClickThrough(on: Boolean, fromBubble: Boolean) {
        val e = env ?: return
        val msg = ClickThroughUi.toast(on, fromBubble, e.prefs.clickThroughHintShown) ?: return
        if (msg == ClickThroughUi.Toast.HOW_TO_OFF) e.prefs.clickThroughHintShown = true
        val res = when (msg) {
            ClickThroughUi.Toast.HOW_TO_OFF -> R.string.overlay_clickthrough_hint
            ClickThroughUi.Toast.TURNED_ON -> R.string.overlay_clickthrough_on
            ClickThroughUi.Toast.TURNED_OFF -> R.string.overlay_clickthrough_off
        }
        Toast.makeText(e.app, res, Toast.LENGTH_SHORT).show()
    }

    // --- 회전·화면 크기 변화 ---

    private val rotation = object : ComponentCallbacks {
        override fun onConfigurationChanged(newConfig: Configuration) {
            main.post {
                panel?.web?.let { WebText.follow(it.view, newConfig) }
                repaint()
                relayout()
            }
        }

        @Deprecated("Deprecated in Java")
        override fun onLowMemory() = Unit
    }

    /**
     * 라이트·다크가 바뀌면 떠 있는 창도 새 색으로 칠한다. 바뀌는 동안의 프레임은 보내지 않는다: 옛 색의 패널이 찍힌 그림을
     * 새 색으로 판정하면 '찍히지 않음'이 되어, 패널의 글자를 게임 화면으로 읽는다(D219).
     * 패널 안의 웹 화면은 시스템 밝기를 스스로 따라가지 못해(D342) 지금 밝기를 알려 준다
     */
    private fun repaint() {
        bubble?.paint(clickThrough)
        placeLine()
        if (panel?.paint() != true) return
        hold.changed(SystemClock.elapsedRealtime())
        snapshotOccluders()
        postStateToPanel()
    }

    /** 끌기 시작할 때의 화면 크기 */
    private var dragScreen: Pair<Int, Int>? = null

    /** 기억한 비율로 다시 놓고 화면 안으로 맞춘다 */
    private fun relayout() {
        // 끌던 중에 회전하면 그만두고 기억한 자리로 되돌린다(닫기 자리는 옛 화면 기준이다). 화면 크기가 그대로인 변화는 넘어간다
        if (env?.screen?.size() != dragScreen) bubbleTouch?.cancel()
        placeWindows()
    }

    private fun placeWindows() {
        val e = env ?: return
        panel?.let {
            it.place(e.prefs)
            updateLayout(it.root, it.params)
        }
        placeBubble()
    }
}
