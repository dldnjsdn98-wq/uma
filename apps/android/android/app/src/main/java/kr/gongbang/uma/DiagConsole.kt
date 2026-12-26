package kr.gongbang.uma

import android.content.pm.ApplicationInfo
import android.util.Log
import android.webkit.ConsoleMessage
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebChromeClient

/**
 * 화면의 진단 줄만 logcat에 남긴다(개발용 빌드). Capacitor의 로그는 플러그인 호출 내용(API 키, 물어본 내용)을 그대로 쓰므로
 * capacitor.config.json의 loggingBehavior로 껐고, 그때 함께 꺼지는 console 가운데 숫자·id뿐인 UmaCapture 줄만 여기서 되살린다.
 */
class DiagConsole(bridge: Bridge) : BridgeWebChromeClient(bridge) {
    private val debug = bridge.context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

    override fun onConsoleMessage(m: ConsoleMessage): Boolean {
        if (debug) line(m.message())?.let { Log.i("Capacitor/Console", it) }
        return true // 처리했다고 답해야 WebView가 따로 logcat에 쓰지 않는다
    }

    companion object {
        fun line(message: String?): String? = message?.takeIf { it.startsWith("UmaCapture ") }
    }
}
