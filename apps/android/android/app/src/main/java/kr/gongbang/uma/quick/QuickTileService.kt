package kr.gongbang.uma.quick

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import kr.gongbang.uma.R
import kr.gongbang.uma.capture.CaptureSession

/** 빠른 설정 타일: 누르면 QuickStartActivity. 시스템만 붙을 수 있다(BIND_QUICK_SETTINGS_TILE). 화면 공유는 앱이 허락 창으로 묻는다 */
class QuickTileService : TileService() {
    override fun onStartListening() {
        val tile = qsTile ?: return
        val on = CaptureSession.running
        tile.state = if (on) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.subtitle = getString(if (on) R.string.quick_connected else R.string.quick_connect)
        tile.updateTile()
    }

    override fun onClick() {
        if (isLocked) unlockAndRun(::open) else open()
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    private fun open() {
        val intent = Intent(this, QuickStartActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE))
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
        }
    }
}
