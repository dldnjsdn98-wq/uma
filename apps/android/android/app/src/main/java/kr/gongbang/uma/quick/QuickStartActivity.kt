package kr.gongbang.uma.quick

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import kr.gongbang.uma.MainActivity
import kr.gongbang.uma.capture.CaptureSession
import kr.gongbang.uma.overlay.OverlayController

/**
 * 타일과 바로 가기가 여는 화면 없는 액티비티: 연결 중이면 게임 위에 패널만 펴고, 아니면 앱을 열어 연결을 맡긴다.
 * 앱과 다른 태스크라(taskAffinity="") 패널만 펼 때 앱 화면이 앞으로 오지 않는다. 다른 앱은 부를 수 없다(exported=false).
 */
class QuickStartActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        when (QuickStart.decide(CaptureSession.running) { OverlayController.show(this) }) {
            QuickStart.Action.OPEN_PANEL -> OverlayController.setExpanded(true)
            QuickStart.Action.CONNECT -> {
                QuickStart.request()
                startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }
        finish()
    }
}
