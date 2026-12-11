package kr.gongbang.uma

import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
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
    }
}
