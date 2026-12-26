package kr.gongbang.uma

import android.util.Log
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature

/**
 * 앱 안의 WebView가 인터넷에 연결하지 못하게 한다(D344). 화면은 모두 APK 안의 파일이라 인터넷이 필요 없는데, 시스템 WebView는
 * 스스로도 구글에 연결한다(예: 입력 칸의 자동 완성을 서버에 묻기). 이런 요청은 CSP도 shouldInterceptRequest도 거치지 않고 끄는
 * 설정도 없어서, WebView의 연결을 모두 이 기기의 닫힌 포트로 보낸다.
 * 이 프로세스의 WebView 전체(앱 화면과 패널)에 적용되고, AI에게 묻는 네이티브 요청(HttpURLConnection)에는 적용되지 않는다.
 */
object WebNetworkBlock {
    /** 앱은 1024 아래의 포트를 열 수 없으므로 다른 앱이 이 자리에서 받을 수 없다 */
    private const val CLOSED = "127.0.0.1:9"

    private var installed = false

    /** WebView를 만들기 전에 메인 스레드에서 부른다. 막지 못하는 WebView에서도 앱은 그대로 연다 */
    fun install() {
        if (installed) return
        try {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) return
            val config = ProxyConfig.Builder().addProxyRule(CLOSED).build()
            ProxyController.getInstance().setProxyOverride(config, Runnable::run) {}
            installed = true
        } catch (e: RuntimeException) {
            Log.w("UmaWebBlock", "WebView의 연결을 막지 못함: ${e.javaClass.simpleName}")
        }
    }
}
