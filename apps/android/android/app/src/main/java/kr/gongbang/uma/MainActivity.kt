package kr.gongbang.uma

import android.content.res.Configuration
import android.os.Bundle
import android.os.SystemClock
import androidx.activity.OnBackPressedCallback
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle
import com.getcapacitor.BridgeActivity
import com.getcapacitor.WebViewListener
import kr.gongbang.uma.ai.AiPlugin
import kr.gongbang.uma.capture.CaptureSession
import kr.gongbang.uma.capture.ScreenCapturePlugin
import kr.gongbang.uma.capture.ScreenCaptureService
import kr.gongbang.uma.device.DevicePlugin
import kr.gongbang.uma.ocr.NativeOcrPlugin
import kr.gongbang.uma.overlay.OutlineOverlay
import kr.gongbang.uma.overlay.OverlayController
import kr.gongbang.uma.overlay.OverlayKeepAliveService
import kr.gongbang.uma.overlay.OverlayPlugin

/**
 * 공용 렌더러(WebView)를 띄우는 액티비티. 앱 안 플러그인 5종을 Capacitor에 등록한다.
 * 화면은 읽기만 한다: 접근성 서비스·입력 주입·다른 앱 메모리 접근을 쓰지 않는다.
 */
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ScreenCapturePlugin::class.java)
        registerPlugin(OverlayPlugin::class.java)
        registerPlugin(NativeOcrPlugin::class.java)
        registerPlugin(DevicePlugin::class.java)
        registerPlugin(AiPlugin::class.java)
        WebNetworkBlock.install()
        super.onCreate(savedInstanceState)
        current = this
        enableEdgeToEdge()
        bridge?.let { it.webView.webChromeClient = DiagConsole(it) }
        // 웹 화면이 그려지기 전의 흰 바탕을 앱 바탕색으로 바꾼다(시작 화면에서 넘어올 때 번쩍이지 않게)
        bridge?.webView?.setBackgroundColor(ContextCompat.getColor(this, R.color.app_background))
        // 게임 화면에 있는 동안(앱이 뒤에 있어도) 인식 파이프라인이 돌도록 WebView 렌더러 우선순위를 낮추지 않는다
        bridge?.webView?.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        recoverFromRendererGone()
        keepPageVisibleWhileCapturing()
        OverlayKeepAliveService.install(this)
        fitWebViewToSafeArea()
        handleBackInApp()
    }

    /**
     * 앱 화면의 렌더러가 죽으면(메모리 부족 등) 앱을 끝내지 않고 화면을 새로 만든다. 패널 WebView와 렌더러를 함께 쓸 수 있어
     * 패널 쪽만 처리해서는 막지 못한다. 프레임을 읽던 페이지가 사라졌으므로 캡처도 끝낸다(받는 쪽 없이 화면 공유가 남지 않게).
     */
    private fun recoverFromRendererGone() {
        val createdAt = SystemClock.elapsedRealtime()
        bridge?.addWebViewListener(object : WebViewListener() {
            override fun onRenderProcessGone(webView: WebView, detail: RenderProcessGoneDetail): Boolean {
                // 뜨자마자 또 죽으면 다시 만들기를 되풀이하지 않고 시스템에 맡긴다(앱 종료)
                if (!RendererRecovery.shouldRecreate(SystemClock.elapsedRealtime() - createdAt)) return false
                ScreenCaptureService.stop(this@MainActivity)
                window.decorView.post { recreate() }
                return true
            }
        })
    }

    private var onCaptureRunning: ((Boolean) -> Unit)? = null

    /**
     * 화면을 읽는 동안에는 앱이 뒤에 있어도 페이지를 '보이는 중'으로 둔다(KeepVisibleWebView).
     * 그래야 Chromium이 뒤에 있는 페이지의 타이머를 1분에 한 번까지 묶지 않아 인식이 이어진다.
     */
    private fun keepPageVisibleWhileCapturing() {
        val web = bridge?.webView as? KeepVisibleWebView ?: return
        val l: (Boolean) -> Unit = { on -> web.post { web.keepVisible = on } }
        onCaptureRunning = l
        CaptureSession.addRunningListener(l)
        web.keepVisible = CaptureSession.running
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        bridge?.webView?.let { WebText.follow(it, newConfig) }
    }

    override fun onResume() {
        super.onResume()
        CaptureSession.appFront.resumed(split = isInMultiWindowMode)
        OverlayController.appFrontChanged()
    }

    override fun onPause() {
        CaptureSession.appFront.paused(SystemClock.elapsedRealtime(), split = isInMultiWindowMode)
        OverlayController.appFrontChanged()
        super.onPause()
    }

    override fun onMultiWindowModeChanged(isInMultiWindowMode: Boolean, newConfig: Configuration) {
        super.onMultiWindowModeChanged(isInMultiWindowMode, newConfig)
        if (!lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) return
        CaptureSession.appFront.resumed(split = isInMultiWindowMode)
        OverlayController.appFrontChanged()
    }

    override fun onStop() {
        if (current === this) CaptureSession.appFront.stopped(SystemClock.elapsedRealtime())
        super.onStop()
    }

    override fun onDestroy() {
        onCaptureRunning?.let { CaptureSession.removeRunningListener(it) }
        onCaptureRunning = null
        // 그리던 화면이 없어졌다. 새 화면이 이미 떴으면(늦게 온 onDestroy) 그 화면의 테두리는 건드리지 않는다
        if (current === this) {
            current = null
            OutlineOverlay.clear()
            OverlayController.clearLine()
        }
        super.onDestroy()
    }

    /**
     * 시스템 뒤로가기: 떠 있는 층(대화상자·드로어·메뉴) 닫기 → 앱 안 이전 화면 → 첫 화면이면 기본 동작(앱을 뒤로).
     * 판단은 BackNavigation(순수 함수, JVM 테스트). 공용 라우터는 pushState + hashchange라 goBack으로 이전 화면이 된다.
     */
    private fun handleBackInApp() {
        val callback = object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val web = bridge?.webView
                if (web == null) {
                    fallBack()
                    return
                }
                web.evaluateJavascript(BackNavigation.SCRIPT) { result ->
                    when (BackNavigation.decide(BackNavigation.pageHandled(result), web.canGoBack())) {
                        BackNavigation.Action.HANDLED_BY_PAGE -> Unit
                        BackNavigation.Action.GO_BACK -> web.goBack()
                        BackNavigation.Action.DEFAULT -> fallBack()
                    }
                }
            }

            private fun fallBack() {
                isEnabled = false
                onBackPressedDispatcher.onBackPressed()
                isEnabled = true
            }
        }
        onBackPressedDispatcher.addCallback(this, callback)
    }

    /**
     * 상단바·노치(디스플레이 컷아웃)·하단 내비게이션 바·키보드 자리를 WebView 바깥 여백으로 비운다.
     * 앱 화면(고정 하단 탭 포함)이 시스템 막대 밑에 깔리지 않는다. 막대 뒤 색은 DevicePlugin.setSystemBars가 테마에 맞춘다.
     * 여백은 여기서만 준다: Capacitor의 SystemBars도 키보드 높이만큼 화면을 줄이므로 꺼 두었다(capacitor.config.json의
     * insetsHandling, D110). 매니페스트의 adjustResize는 Android 10에서도 키보드 높이가 오게 한다.
     */
    private fun fitWebViewToSafeArea() {
        val web = bridge?.webView ?: return
        ViewCompat.setOnApplyWindowInsetsListener(web) { v, insets ->
            val b = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime(),
            )
            val lp = v.layoutParams as? ViewGroup.MarginLayoutParams
            if (lp != null &&
                (lp.leftMargin != b.left || lp.topMargin != b.top || lp.rightMargin != b.right || lp.bottomMargin != b.bottom)
            ) {
                lp.setMargins(b.left, b.top, b.right, b.bottom)
                v.layoutParams = lp
            }
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(web)
    }

    private companion object {
        /** 지금 화면. onDestroy가 새 화면보다 늦게 와도 구별하려고 둔다(없어질 때 비운다) */
        var current: MainActivity? = null
    }
}
