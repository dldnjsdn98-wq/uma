package kr.gongbang.uma.overlay

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import kr.gongbang.uma.WebNetworkBlock

/**
 * 패널 안의 작은 WebView. APK 안 공용 번들(overlay.html)만 연다 — 다른 주소로의 이동·요청은 막는다.
 * 메시지는 패널 출처의 메인 프레임에서 온 것만 받는다([onMessage], 메인 스레드).
 * 렌더러가 죽으면 이 WebView는 더 쓸 수 없다: [onGone]에서 버린다.
 */
internal class PanelWeb(app: Context, private val onMessage: (String) -> Unit, private val onGone: (PanelWeb) -> Unit) {
    private var reply: JavaScriptReplyProxy? = null
    val view: WebView = create(app)

    /** 앱 → 패널(패널이 먼저 'ready'를 보낸 뒤부터 전달된다) */
    fun post(json: String) {
        reply?.postMessage(json)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun create(app: Context): WebView {
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(app))
            .build()
        WebNetworkBlock.install()
        val w = WebView(app)
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(false)
        }
        w.setBackgroundColor(0)
        w.webViewClient = object : WebViewClient() {
            // 처리하지 않으면(false) 시스템이 앱 전체를 끝낸다
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                onGone(this@PanelWeb)
                return true
            }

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
                onMessage(message.data ?: return@addWebMessageListener)
            }
        }
        w.loadUrl(PANEL_URL)
        return w
    }

    private companion object {
        const val ORIGIN = "https://appassets.androidplatform.net"
        const val PANEL_URL = "$ORIGIN/assets/public/overlay.html"
    }
}
