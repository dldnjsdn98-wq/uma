package kr.gongbang.uma.capture

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.IntentCompat
import kr.gongbang.uma.MainActivity
import kr.gongbang.uma.R
import kr.gongbang.uma.isDevBuild
import kr.gongbang.uma.overlay.OutlineOverlay
import kr.gongbang.uma.overlay.OverlayController

/**
 * 화면 캡처 포그라운드 서비스(type mediaProjection, 상시 알림).
 * MediaProjection → 축소한 VirtualDisplay → ImageReader → FrameGate(초당 fps장, 변화 없으면 건너뜀)
 * → JPEG/PNG 인코딩 → CaptureSession.mailbox(메모리 한 장). 파일로 저장하거나 네트워크로 보내지 않는다.
 * 여기는 서비스 수명·투영·알림만 맡고, 그림 한 장을 다루는 일은 FrameProcessor(캡처 스레드)가 한다.
 *
 * Android 14+: 허락(createScreenCaptureIntent)은 세션마다 받고, startForeground(type mediaProjection)를
 * 허락 뒤·getMediaProjection 전에 부른다. 콜백을 등록한 뒤에 VirtualDisplay를 만든다.
 */
class ScreenCaptureService : Service() {
    @Volatile private var thread: HandlerThread? = null
    @Volatile private var handler: Handler? = null
    @Volatile private var projection: MediaProjection? = null
    @Volatile private var display: VirtualDisplay? = null
    @Volatile private var reader: ImageReader? = null
    private var frames: FrameProcessor? = null
    /** 초당 장수 제한에 걸려 아직 보지 않은 가장 새 그림(캡처 스레드). 화면이 이 그림에서 멈추면 새 그림이 다시 오지 않는다 */
    private var waiting: Image? = null
    /** 공유 중인 앱이 화면에 보이는지(앱 하나만 공유, Android 14+). 가려지면 마지막 그림을 다시 보내지 않는다 */
    private var contentVisible = true
    private var opts = CaptureOptions()
    private val screen = CaptureScreen(this)

    /** 이 공유를 끝낸 까닭. 아직 아무도 끝내지 않았으면 null. 시스템의 중지 알림은 캡처 스레드에서 온다 */
    @Volatile private var end: CaptureEnd? = null

    /** 이 서비스가 맡은 공유 번호(CaptureSession.starting). 아직 없으면 0 */
    private var session = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_SHOW_BUBBLE) {
            // 상시 알림의 [버블 띄우기]: 패널을 닫아 버블이 사라졌을 때 다시 띄운다(캡처 중일 때만 알림이 있다)
            if (session == 0) closeStray(startId) else OverlayController.show(this)
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_HIDE_BUBBLE) {
            // 상시 알림의 [버블 숨기기]: 오버레이(버블·패널)를 끈다. 캡처는 계속한다
            if (session == 0) closeStray(startId) else OverlayController.hide()
            return START_NOT_STICKY
        }
        if (intent == null || intent.action == ACTION_STOP) {
            val asked = if (intent == null) CaptureEnd.SYSTEM else CaptureEnd.asked(intent.getBooleanExtra(EXTRA_FROM_APP, false))
            if (session == 0) {
                closeStray(startId)
            } else {
                end = asked
                finish()
            }
            // 끝내기 시작한 뒤에 내린다: 먼저 내리면 상시 알림을 [버블 띄우기]로 다시 그린다
            if (asked.hidesBubble) OverlayController.hide()
            return START_NOT_STICKY
        }
        val id = intent.getIntExtra(EXTRA_SESSION, 0)
        if (session != 0) {
            // 이미 다른 공유를 맡았다(끝나는 중): 새 공유는 시작하지 못했다고 알린다
            CaptureSession.ended(id, "error")
            return START_NOT_STICKY
        }
        session = id
        val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
        val data = IntentCompat.getParcelableExtra(intent, EXTRA_DATA, Intent::class.java)
        if (resultCode != Activity.RESULT_OK || data == null) {
            end = CaptureEnd.ERROR
            finish()
            return START_NOT_STICKY
        }
        opts = CaptureOptions.readFrom(intent)
        try {
            startForeground(NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
            notice.raised(session)
            begin(resultCode, data)
        } catch (e: Exception) {
            if (isDevBuild) Log.e(TAG, "capture start failed", e)
            end = CaptureEnd.ERROR
            finish()
        }
        return START_NOT_STICKY
    }

    /** 맡은 공유를 끝내기 시작한다. 이때부터 상시 알림을 다시 그리지 않는다(D490) */
    private fun finish() {
        notice.ending(session)
        CaptureSession.stopping()
        stopSelf()
    }

    /** 맡은 공유가 없는데 알림의 단추가 눌렸다: 남은 알림을 지운다. 바로 뒤에 새 시작이 와 있으면 그것까지 끄지 않게 startId로 멈춘다 */
    private fun closeStray(startId: Int) {
        clearNotification(0)
        stopSelf(startId)
    }

    private fun clearNotification(session: Int) {
        if (notice.closed(session)) getSystemService(NotificationManager::class.java).cancel(NOTIFICATION_ID)
    }

    private fun begin(resultCode: Int, data: Intent) {
        val t = HandlerThread("uma-capture").also { it.start() }
        thread = t
        val h = Handler(t.looper)
        handler = h
        val mpm = getSystemService(MediaProjectionManager::class.java)
        val mp = mpm.getMediaProjection(resultCode, data) ?: throw IllegalStateException("no projection")
        projection = mp
        mp.registerCallback(
            object : MediaProjection.Callback() {
                override fun onStop() {
                    // 사용자가 시스템 UI에서 공유를 멈추거나 다른 앱이 캡처를 가져감
                    // 앱이나 알림에서 이미 멈췄으면 그 까닭을 둔다(투영을 놓을 때도 불린다)
                    if (end == null) end = CaptureEnd.SYSTEM
                    finish()
                }

                override fun onCapturedContentResize(width: Int, height: Int) {
                    screen.contentSize = width to height
                    h.post { resize() }
                }

                override fun onCapturedContentVisibilityChanged(isVisible: Boolean) {
                    contentVisible = isVisible
                    frames?.contentVisible = isVisible
                    // 다른 앱 위에 옛 화면 기준의 테두리가 남지 않게
                    if (!isVisible) {
                        dropWaiting()
                        CaptureSession.updateView(null)
                        Handler(mainLooper).post { OutlineOverlay.lose() }
                    } else {
                        // 돌아온 화면이 가려지기 전과 비슷해도 바로 보내, 테두리를 다시 그릴 수 있음을 곧 알린다
                        frames?.passSimilar(SystemClock.elapsedRealtime(), RETURN_PASS_MS)
                    }
                }
            },
            h,
        )
        frames = FrameProcessor(screen, opts)
        CaptureSession.started(session)
        val (w, h2) = targetSize()
        val r = newReader(w, h2)
        reader = r
        display = mp.createVirtualDisplay(
            "uma-capture",
            w,
            h2,
            resources.displayMetrics.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            r.surface,
            null,
            h,
        )
        scheduleKeepAlive()
        CaptureSession.passSimilar = { ms -> h.post { passSimilar(h, ms) } }
        // 캡처 중에는 버블을 띄워 둔다(발견 0건이어도). 허락 창에서 시스템이 버블을 떼어 냈으면 다시 만든다
        // 그사이 끝내라고 했으면 띄우지 않는다: 앱이 이미 버블을 내렸을 수 있다(D491)
        Handler(mainLooper).post { if (CaptureSession.joinable) OverlayController.show(this) }
    }

    private fun targetSize(): Pair<Int, Int> {
        val (sw, sh) = screen.size()
        return FrameGate.scaledSize(sw, sh, opts.maxWidth)
    }

    private fun newReader(w: Int, h: Int): ImageReader =
        // 3장: 들고 있는 그림(waiting) + acquireLatestImage가 쓰는 2장
        ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 3).also {
            it.setOnImageAvailableListener({ r -> onImage(r) }, handler)
        }

    /** 화면 회전·단일 앱 크기 변화: 같은 VirtualDisplay를 새 크기·새 ImageReader로 바꾼다 */
    private fun resize() {
        val d = display ?: return
        val (w, h) = targetSize()
        val old = reader
        if (old != null && old.width == w && old.height == h) return
        val r = newReader(w, h)
        reader = r
        d.resize(w, h, resources.displayMetrics.densityDpi)
        d.surface = r.surface
        dropWaiting()
        old?.close()
        frames?.reset()
        val h2 = handler ?: return
        h2.removeCallbacks(checkFit)
        if (old == null) return
        frames?.fit?.resized(SystemClock.elapsedRealtime(), old.width to old.height)
        h2.postDelayed(checkFit, FIT_CHECK_MS)
    }

    /**
     * 회전 뒤 잠시 지나 확인한다: 그사이 화면 크기가 또 바뀌었으면 맞추고, 그림이 옛 크기 자리에 남아 있으면(D109)
     * 다시 맞추게 한다. 같은 크기로 부르는 resize는 무시되므로 두 줄 줄였다가 되돌린다. 횟수는 RotationFit이 제한한다.
     */
    private val checkFit = object : Runnable {
        override fun run() {
            val h = handler ?: return
            val d = display ?: return
            val f = frames ?: return
            val size = reader?.let { it.width to it.height } ?: return
            resize()
            if (reader?.let { it.width to it.height } != size) return // 새 크기로 다시 예약됐다
            val (from, to) = (f.fit.watching(SystemClock.elapsedRealtime()) ?: return) to size
            val n = f.fit.nextTry()
            if (n > 0) {
                // 진단용(숫자만): 실기기에서 다시 맞춘 때와 횟수를 본다
                if (isDevBuild) Log.i(TAG, "refit $n/${RotationFit.MAX_TRIES} ${from.first}x${from.second} -> ${to.first}x${to.second}")
                val dpi = resources.displayMetrics.densityDpi
                d.resize(to.first, to.second - 2, dpi)
                h.postDelayed({ if (reader?.width == to.first && reader?.height == to.second) d.resize(to.first, to.second, dpi) }, REFIT_BACK_MS)
            }
            h.postDelayed(this, FIT_CHECK_MS)
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        handler?.post { resize() }
    }

    private fun onImage(r: ImageReader) {
        val image = try {
            r.acquireLatestImage()
        } catch (e: IllegalStateException) {
            null
        } ?: return
        dropWaiting()
        val wait = frames?.waitMs(SystemClock.elapsedRealtime()) ?: 0
        if (wait > 0) {
            // 버리지 않고 들고 있다가 볼 때가 되면 본다. 그사이 더 새 그림이 오면 그것으로 바꾼다
            waiting = image
            handler?.postDelayed(lookAtWaiting, wait)
            return
        }
        image.use { frames?.offer(it) }
    }

    private val lookAtWaiting = Runnable {
        val image = waiting ?: return@Runnable
        waiting = null
        image.use { frames?.offer(it) }
    }

    private fun dropWaiting() {
        handler?.removeCallbacks(lookAtWaiting)
        waiting?.close()
        waiting = null
    }

    /** 화면이 멈추면 새 그림이 오지 않는다: keepAliveMs마다 마지막 프레임을 다시 올린다(다수결 표) */
    private fun scheduleKeepAlive() {
        val h = handler ?: return
        h.postDelayed(
            object : Runnable {
                override fun run() {
                    val f = frames ?: return
                    val now = SystemClock.elapsedRealtime()
                    if (contentVisible) f.keepAlive(now)
                    logFlow(now)
                    h.postDelayed(this, opts.keepAliveMs / 2)
                }
            },
            opts.keepAliveMs,
        )
    }

    /** JS 요청(FrameSource.passSimilar): ms 동안 비슷한 프레임도 초당 장수 제한 안에서 보낸다 */
    private fun passSimilar(h: Handler, ms: Long) {
        frames?.passSimilar(SystemClock.elapsedRealtime(), ms) ?: return
        h.removeCallbacks(repeatLast)
        h.post(repeatLast)
    }

    private val repeatLast = object : Runnable {
        override fun run() {
            val again = contentVisible && frames?.repeatLast(SystemClock.elapsedRealtime()) == true
            if (again) handler?.postDelayed(this, REPEAT_MS)
        }
    }

    private var lastFlowLog = 0L

    /** 진단 로그(개발용 빌드만, logcat 태그 UmaCapture): 30초마다 올림·요청·넘김 수, JS 처리가 멈추면 한 번 경고. 그림은 남기지 않는다 */
    private fun logFlow(now: Long) {
        if (!isDevBuild) return
        val f = CaptureSession.flow
        if (f.stalledOnce(now)) Log.w(TAG, "JS 처리 멈춤 의심: " + f.summary(f.snapshot(now)))
        if (now - lastFlowLog < FLOW_LOG_MS) return
        lastFlowLog = now
        Log.i(TAG, f.summary(f.snapshot(now)))
    }

    private fun buildNotification(): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, getString(R.string.capture_channel), NotificationManager.IMPORTANCE_LOW),
        )
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE,
        )
        val stop = PendingIntent.getService(
            this,
            1,
            Intent(this, ScreenCaptureService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE,
        )
        val b = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_capture)
            .setContentTitle(getString(R.string.capture_running))
            .setContentIntent(open)
        when (CaptureNotification.bubbleAction(OverlayController.shown, OverlayController.permitted(this))) {
            CaptureNotification.BubbleAction.SHOW -> b.addAction(
                0,
                getString(R.string.capture_show_bubble),
                PendingIntent.getService(
                    this,
                    2,
                    Intent(this, ScreenCaptureService::class.java).setAction(ACTION_SHOW_BUBBLE),
                    PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            CaptureNotification.BubbleAction.HIDE -> b.addAction(
                0,
                getString(R.string.capture_hide_bubble),
                PendingIntent.getService(
                    this,
                    3,
                    Intent(this, ScreenCaptureService::class.java).setAction(ACTION_HIDE_BUBBLE),
                    PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            CaptureNotification.BubbleAction.NONE -> Unit
        }
        return b
            .addAction(0, getString(R.string.capture_stop), stop)
            .setOngoing(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    /** 버블이 뜨고 사라질 때 상시 알림을 다시 그린다([버블 띄우기]를 보였다 숨김) */
    private val refreshNotification: () -> Unit = {
        if (notice.canRefresh(session)) {
            getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification())
        }
    }

    override fun onCreate() {
        super.onCreate()
        OverlayController.addStateListener(refreshNotification)
    }

    override fun onDestroy() {
        OverlayController.removeStateListener(refreshNotification)
        CaptureSession.passSimilar = null
        val h = handler
        val t = thread
        handler = null
        thread = null
        if (h != null) {
            // 캡처 스레드에서 해제한다: 그 스레드가 처리 중인 프레임(onImage)이 끝난 뒤에 차례가 와서,
            // 쓰는 중인 ImageReader·비트맵을 메인 스레드가 먼저 닫는 경쟁이 없다
            h.removeCallbacksAndMessages(null)
            h.post {
                releaseCapture()
                t?.quitSafely()
            }
        } else {
            releaseCapture()
            t?.quitSafely()
        }
        CaptureSession.ended(session, (end ?: CaptureEnd.APP).reason)
        clearNotification(session)
        super.onDestroy()
    }

    private fun releaseCapture() {
        try {
            waiting?.close()
            display?.release()
            reader?.close()
            projection?.stop()
        } catch (e: Exception) {
            if (isDevBuild) Log.w(TAG, "release", e)
        }
        display = null
        reader = null
        projection = null
        waiting = null
        frames = null
    }

    companion object {
        private const val TAG = "UmaCapture"
        private val notice = CaptureNotice()
        private const val FLOW_LOG_MS = 30_000L

        /** 가려졌던 앱이 돌아온 뒤 비슷한 프레임도 보내는 시간 */
        private const val RETURN_PASS_MS = 1000L

        /** 회전 뒤 그림이 제자리에 왔는지 보는 간격 */
        private const val FIT_CHECK_MS = 700L

        /** 다시 맞추려고 줄인 크기를 되돌리기까지 */
        private const val REFIT_BACK_MS = 150L

        /** passSimilar 동안 마지막 그림을 다시 볼 간격(실제로 보내는 간격은 FrameGate의 초당 장수 제한이 정한다) */
        private const val REPEAT_MS = 100L
        private const val CHANNEL_ID = "capture"
        private const val NOTIFICATION_ID = 0x7519
        const val ACTION_START = "kr.gongbang.uma.capture.START"
        const val ACTION_STOP = "kr.gongbang.uma.capture.STOP"
        const val ACTION_SHOW_BUBBLE = "kr.gongbang.uma.capture.SHOW_BUBBLE"
        const val ACTION_HIDE_BUBBLE = "kr.gongbang.uma.capture.HIDE_BUBBLE"
        const val EXTRA_RESULT_CODE = "resultCode"
        const val EXTRA_DATA = "data"
        const val EXTRA_FROM_APP = "fromApp"
        const val EXTRA_SESSION = "session"

        fun start(ctx: Context, session: Int, resultCode: Int, data: Intent, opts: CaptureOptions) {
            val i = Intent(ctx, ScreenCaptureService::class.java)
                .setAction(ACTION_START)
                .putExtra(EXTRA_SESSION, session)
                .putExtra(EXTRA_RESULT_CODE, resultCode)
                .putExtra(EXTRA_DATA, data)
            ctx.startForegroundService(opts.writeTo(i))
        }

        fun stop(ctx: Context) {
            if (!CaptureSession.active) return
            CaptureSession.stopping()
            ctx.startService(
                Intent(ctx, ScreenCaptureService::class.java).setAction(ACTION_STOP).putExtra(EXTRA_FROM_APP, true),
            )
        }
    }
}
