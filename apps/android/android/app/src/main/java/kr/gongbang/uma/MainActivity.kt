package kr.gongbang.uma

import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.BridgeActivity
import kr.gongbang.uma.capture.ScreenCapturePlugin
import kr.gongbang.uma.device.DevicePlugin
import kr.gongbang.uma.ocr.NativeOcrPlugin
import kr.gongbang.uma.overlay.OverlayPlugin

/**
 * 공용 렌더러(WebView)를 띄우는 액티비티. 앱 안 플러그인 4종을 Capacitor에 등록한다.
 * 화면은 읽기만 한다: 접근성 서비스·입력 주입·다른 앱 메모리 접근을 쓰지 않는다.
 */
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ScreenCapturePlugin::class.java)
        registerPlugin(OverlayPlugin::class.java)
        registerPlugin(NativeOcrPlugin::class.java)
        registerPlugin(DevicePlugin::class.java)
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // 게임 화면에 있는 동안(앱이 뒤에 있어도) 인식 파이프라인이 돌도록 WebView 렌더러 우선순위를 낮추지 않는다
        bridge?.webView?.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        fitWebViewToSafeArea()
    }

    /**
     * 상단바·노치(디스플레이 컷아웃)·하단 내비게이션 바·키보드 자리를 WebView 바깥 여백으로 비운다.
     * 앱 화면(고정 하단 탭 포함)이 시스템 막대 밑에 깔리지 않는다. 막대 뒤 색은 DevicePlugin.setSystemBars가 테마에 맞춘다.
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
}
