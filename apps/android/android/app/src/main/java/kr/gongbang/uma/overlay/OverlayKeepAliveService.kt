package kr.gongbang.uma.overlay

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import kr.gongbang.uma.MainActivity
import kr.gongbang.uma.R
import kr.gongbang.uma.capture.CaptureSession

/**
 * 버블 지킴이(포그라운드 서비스, 상시 알림 "버블 표시 중" + [버블 숨기기]). 화면 캡처 없이 버블만 떠 있을 때만 돈다
 * (OverlayKeepAlive.shouldRun). 하는 일은 알림을 띄워 두는 것뿐 — 화면·입력·네트워크를 다루지 않는다.
 */
class OverlayKeepAliveService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_HIDE) {
            OverlayController.hide()
            // 뒤에 새 시작이 와 있으면 그것까지 멈추지 않는다
            stopSelf(startId)
            return START_NOT_STICKY
        }
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else {
            0
        }
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), type)
        } catch (e: Exception) {
            // 시작 제한 등으로 못 띄우면 조용히 그만둔다(버블은 그대로, 지킴만 없음)
            switch.failed()
            stopSelf()
            return START_NOT_STICKY
        }
        // 그 사이 조건이 바뀌었으면 바로 내린다
        if (!switch.entered()) stopSelf()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        switch.destroyed()
        super.onDestroy()
    }

    private fun buildNotification(): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, getString(R.string.overlay_keepalive_channel), NotificationManager.IMPORTANCE_MIN),
        )
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE,
        )
        val hide = PendingIntent.getService(
            this,
            1,
            Intent(this, OverlayKeepAliveService::class.java).setAction(ACTION_HIDE),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_capture)
            .setContentTitle(getString(R.string.overlay_keepalive_running))
            .setContentIntent(open)
            .addAction(0, getString(R.string.capture_hide_bubble), hide)
            .setOngoing(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "overlay"
        private const val NOTIFICATION_ID = 0x7520
        const val ACTION_HIDE = "kr.gongbang.uma.overlay.HIDE"

        private val switch = KeepAliveSwitch()

        @Volatile
        private var installed = false

        /**
         * 버블·캡처 상태가 바뀔 때마다 지킴이를 켜고 끈다(앱 시작 때 한 번). 버블을 띄우는 앱은 "다른 앱 위에 표시"
         * 권한과 보이는 오버레이 창이 있어 뒤에서도 포그라운드 서비스를 시작할 수 있다(Android 12+ 예외).
         */
        fun install(ctx: Context) {
            if (installed) return
            installed = true
            val app = ctx.applicationContext
            val sync = { sync(app) }
            OverlayController.addStateListener(sync)
            CaptureSession.addRunningListener { sync() }
            sync()
        }

        private fun sync(ctx: Context) {
            val i = Intent(ctx, OverlayKeepAliveService::class.java)
            when (switch.want(OverlayKeepAlive.shouldRun(OverlayController.shown, CaptureSession.running))) {
                KeepAliveSwitch.Action.START -> try {
                    ctx.startForegroundService(i)
                } catch (e: Exception) {
                    // 시작 제한(ForegroundServiceStartNotAllowedException 등): 지킴 없이 계속
                    switch.failed()
                }
                KeepAliveSwitch.Action.STOP -> ctx.stopService(i)
                KeepAliveSwitch.Action.NONE -> Unit
            }
        }
    }
}
