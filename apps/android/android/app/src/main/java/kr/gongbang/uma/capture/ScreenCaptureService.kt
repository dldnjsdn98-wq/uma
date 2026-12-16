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
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.content.IntentCompat
import java.io.ByteArrayOutputStream
import kr.gongbang.uma.MainActivity
import kr.gongbang.uma.R
import kr.gongbang.uma.overlay.OverlayController

/**
 * 화면 캡처 포그라운드 서비스(type mediaProjection, 상시 알림).
 * MediaProjection → 축소한 VirtualDisplay → ImageReader → FrameGate(초당 fps장, 변화 없으면 건너뜀)
 * → JPEG/PNG 인코딩 → CaptureSession.mailbox(메모리 한 장). 파일로 저장하거나 네트워크로 보내지 않는다.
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
    private var gate: FrameGate? = null
    private var opts = CaptureOptions()
    private var startedAt = 0L
    private var padded: Bitmap? = null
    /** 단일 앱 캡처(Android 14+)에서 알려 준 내용 크기. 없으면 화면 크기 */
    private var contentSize: Pair<Int, Int>? = null
    private var endReason = "stopped"
    /** 게임 영역(상태 표시줄·내비게이션 바·레터박스를 뺀 곳). 몇 프레임 같아야 고정하고, 회전·크기 변화 때 다시 찾는다 */
    private val area = GameArea.Stabilizer()
    private val guard = OverlayGuard()
    /** 넓은 화면에서 찾은 가운데 기둥(원본 프레임 좌표). 자르지 않고 파이프라인에 영역 후보로 보낸다 */
    private var pillarCandidate: GameArea.Rect? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_SHOW_BUBBLE) {
            // 상시 알림의 [버블 띄우기]: 패널을 닫아 버블이 사라졌을 때 다시 띄운다(캡처 중일 때만 알림이 있다)
            if (projection == null) stopSelf() else OverlayController.show(this)
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_HIDE_BUBBLE) {
            // 상시 알림의 [버블 숨기기]: 오버레이(버블·패널)를 끈다. 캡처는 계속한다
            if (projection == null) stopSelf() else OverlayController.hide()
            return START_NOT_STICKY
        }
        if (intent == null || intent.action == ACTION_STOP) {
            endReason = if (intent?.getBooleanExtra(EXTRA_FROM_APP, false) == true) "stopped" else "ended"
            stopSelf()
            return START_NOT_STICKY
        }
        if (projection != null) return START_NOT_STICKY // 이미 캡처 중
        val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
        val data = IntentCompat.getParcelableExtra(intent, EXTRA_DATA, Intent::class.java)
        if (resultCode != Activity.RESULT_OK || data == null) {
            endReason = "error"
            stopSelf()
            return START_NOT_STICKY
        }
        opts = CaptureOptions.readFrom(intent)
        try {
            startForeground(NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
            begin(resultCode, data)
        } catch (e: Exception) {
            Log.e(TAG, "capture start failed", e)
            endReason = "error"
            stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun begin(resultCode: Int, data: Intent) {
        val t = HandlerThread("uma-capture").also { it.start() }
        thread = t
        val h = Handler(t.looper)
        handler = h
        gate = FrameGate(opts.fps, opts.diffThreshold, opts.keepAliveMs)
        val mpm = getSystemService(MediaProjectionManager::class.java)
        val mp = mpm.getMediaProjection(resultCode, data) ?: throw IllegalStateException("no projection")
        projection = mp
        mp.registerCallback(
            object : MediaProjection.Callback() {
                override fun onStop() {
                    // 사용자가 시스템 UI에서 공유를 멈추거나 다른 앱이 캡처를 가져감
                    if (endReason == "stopped") endReason = "ended"
                    stopSelf()
                }

                override fun onCapturedContentResize(width: Int, height: Int) {
                    contentSize = width to height
                    h.post { resize() }
                }
            },
            h,
        )
        startedAt = SystemClock.elapsedRealtime()
        CaptureSession.started()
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
        // 캡처 중에는 버블을 띄워 둔다(발견 0건이어도). 허락 창에서 시스템이 버블을 떼어 냈으면 다시 만든다
        Handler(mainLooper).post { OverlayController.show(this) }
    }

    private fun screenSize(): Pair<Int, Int> {
        contentSize?.let { return it }
        val wm = getSystemService(WindowManager::class.java)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val b = wm.currentWindowMetrics.bounds
            b.width() to b.height()
        } else {
            val m = android.util.DisplayMetrics()
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(m)
            m.widthPixels to m.heightPixels
        }
    }

    private fun targetSize(): Pair<Int, Int> {
        val (sw, sh) = screenSize()
        return FrameGate.scaledSize(sw, sh, opts.maxWidth)
    }

    private fun newReader(w: Int, h: Int): ImageReader =
        ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 2).also {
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
        old?.close()
        padded = null
        area.reset()
        guard.reset()
        pillarCandidate = null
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
        image.use { img ->
            val g = gate ?: return
            val now = SystemClock.elapsedRealtime()
            if (g.tooSoon(now)) return
            val plane = img.planes[0]
            val pixelStride = plane.pixelStride
            val rowPx = plane.rowStride / pixelStride
            val w = img.width
            val h = img.height
            var bmp = padded
            if (bmp == null || bmp.width != rowPx || bmp.height != h) {
                bmp = Bitmap.createBitmap(rowPx, h, Bitmap.Config.ARGB_8888)
                padded = bmp
            }
            plane.buffer.rewind()
            bmp.copyPixelsFromBuffer(plane.buffer)
            val small = Bitmap.createScaledBitmap(bmp, FrameGate.SIG * rowPx / w, FrameGate.SIG, true)
            val px = IntArray(FrameGate.SIG * FrameGate.SIG)
            small.getPixels(px, 0, FrameGate.SIG, 0, 0, FrameGate.SIG, FrameGate.SIG)
            small.recycle()
            val sig = FrameGate.signature(px, FrameGate.SIG, FrameGate.SIG)
            CaptureSession.count(FrameGate.isBlack(sig), w, h)
            if (!g.offer(now, sig)) return
            val frame = if (rowPx == w) bmp else Bitmap.createBitmap(bmp, 0, 0, w, h)
            val game = gameArea(frame, w, h)
            val crop = game != null && (game.w != w || game.h != h)
            val sent = if (crop) Bitmap.createBitmap(frame, game!!.x, game.y, game.w, game.h) else frame
            if (!guard.offer(now, overlayGrid(sent))) {
                // 위쪽에 알림·상태 표시줄이 겹쳤다: 이 프레임은 버리고 다음 프레임을 기다린다
                CaptureSession.held()
                if (sent !== frame) sent.recycle()
                if (frame !== bmp) frame.recycle()
                return
            }
            // 크기는 recycle 전에 읽어 둔다(해제한 비트맵을 읽지 않게)
            val outW = sent.width
            val outH = sent.height
            val occluded = occlusions(frame, w, h, if (crop) game else null, outW, outH)
            val out = ByteArrayOutputStream(64 * 1024)
            sent.compress(if (opts.png) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG, opts.quality, out)
            if (sent !== frame) sent.recycle()
            if (frame !== bmp) frame.recycle()
            CaptureSession.area = game
            CaptureSession.flow.onPublished()
            CaptureSession.mailbox.publish(
                now - startedAt,
                outW,
                outH,
                if (opts.png) "image/png" else "image/jpeg",
                Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP),
                if (crop) game else null,
                w,
                h,
                CaptureSession.areaNote,
                listOfNotNull(
                    pillarCandidate?.let { relativeTo(it, if (crop) game else null, outW, outH) },
                    GameArea.safeArea(barHints(w, h).top, if (crop) game else null, outW, outH),
                ),
                CaptureSession.stats.held,
                occluded,
            )
        }
    }

    /**
     * 게임 영역 찾기(고정되기 전까지만): 폭 1/4로 줄인 그림에서 가장자리 띠를 걷고, 같은 값이 이어지면 고정한다.
     * 시스템 막대 두께는 힌트로 쓴다(상태 표시줄·노치·내비게이션 바, 프레임 크기로 환산).
     */
    private fun gameArea(frame: Bitmap, w: Int, h: Int): GameArea.Rect? {
        area.fixed?.let { return it }
        val sw = (w / 4).coerceAtLeast(8)
        val sh = (h * sw / w).coerceAtLeast(8)
        val small = Bitmap.createScaledBitmap(frame, sw, sh, true)
        val px = IntArray(sw * sh)
        small.getPixels(px, 0, sw, 0, 0, sw, sh)
        if (small !== frame) small.recycle()
        val found = GameArea.explain(px, sw, sh, barHints(sw, sh), findPillar = opts.areaCandidates)
        val fixed = area.offer(GameArea.scale(found.rect, sw, sh, w, h))
        pillarCandidate = found.pillar?.let { GameArea.scale(GameArea.Rect(it.x, found.rect.y, it.w, found.rect.h), sw, sh, w, h) }
        // 고정되기 전까지는 마지막 판단의 이유를, 고정되면 고정 순간의 이유를 남긴다(진단용)
        CaptureSession.areaNote = GameArea.note(found, w.toDouble() / sw)
        return fixed
    }

    /** 알림 겹침 판단용 밝기 격자(게임 영역을 16×40으로) */
    private fun overlayGrid(b: Bitmap): IntArray {
        val small = Bitmap.createScaledBitmap(b, OverlayGuard.COLS, OverlayGuard.ROWS, true)
        val px = IntArray(OverlayGuard.COLS * OverlayGuard.ROWS)
        small.getPixels(px, 0, OverlayGuard.COLS, 0, 0, OverlayGuard.COLS, OverlayGuard.ROWS)
        if (small !== b) small.recycle()
        return OverlayGuard.grid(px)
    }

    /**
     * 이 프레임에 찍힌 우리 오버레이(버블·패널) 사각형(보낸 프레임 좌표). 전체 화면 공유만 오버레이를 찍으므로,
     * 패널이 열려 있을 때 그 위 여백 띠가 프레임에서 패널 바탕색인지로 "찍힘"을 정해 두고(세션 동안),
     * 찍힐 때만 보낸다(단일 앱 공유에서 게임을 괜히 가리지 않게). 파이프라인(T04)이 그 안 탐침을 뺀다.
     */
    private fun occlusions(frame: Bitmap, w: Int, h: Int, crop: GameArea.Rect?, outW: Int, outH: Int): List<GameArea.Rect> {
        val o = OverlayController.occluders
        if (o.bubble == null && o.panel == null) return emptyList()
        val (sw, sh) = screenSize()
        o.panel?.let { p ->
            OverlayOcclusion.probeStrip(p, o.panelMarginPx, sw, sh, w, h)?.let { s ->
                val px = IntArray(s.w * s.h)
                frame.getPixels(px, 0, s.w, s.x, s.y, s.w, s.h)
                CaptureSession.overlayCaptured = OverlayOcclusion.matchesColor(px, o.panelColor)
            }
        }
        if (CaptureSession.overlayCaptured != true) return emptyList()
        return listOfNotNull(o.bubble, o.panel).mapNotNull { OverlayOcclusion.toFrame(it, sw, sh, w, h, crop, outW, outH) }
    }

    /** 원본 프레임 좌표 사각형 → 보낸(잘린) 프레임 좌표 */
    private fun relativeTo(r: GameArea.Rect, crop: GameArea.Rect?, outW: Int, outH: Int): GameArea.Rect {
        val ox = crop?.x ?: 0
        val oy = crop?.y ?: 0
        val x = (r.x - ox).coerceIn(0, outW - 1)
        val y = (r.y - oy).coerceIn(0, outH - 1)
        return GameArea.Rect(x, y, r.w.coerceAtMost(outW - x), r.h.coerceAtMost(outH - y))
    }

    private fun dimenPx(name: String): Int {
        val id = resources.getIdentifier(name, "dimen", "android")
        return if (id > 0) resources.getDimensionPixelSize(id) else 0
    }

    /** 시스템 막대·컷아웃 두께(화면 픽셀) → 이 프레임 픽셀. 세로면 위·아래, 가로면 위·오른쪽에 내비게이션 바 */
    private fun barHints(fw: Int, fh: Int): GameArea.Hints {
        val (screenW, screenH) = screenSize()
        val k = fw.toDouble() / screenW.coerceAtLeast(1)
        val cutout = try {
            getSystemService(DisplayManager::class.java).getDisplay(android.view.Display.DEFAULT_DISPLAY)?.cutout
        } catch (e: Exception) {
            null
        }
        val status = maxOf(dimenPx("status_bar_height"), cutout?.safeInsetTop ?: 0)
        val nav = dimenPx("navigation_bar_height")
        val portrait = screenH >= screenW
        return GameArea.Hints(
            top = (status * k).toInt(),
            bottom = if (portrait) (nav * k).toInt() else 0,
            left = ((cutout?.safeInsetLeft ?: 0) * k).toInt(),
            right = if (portrait) ((cutout?.safeInsetRight ?: 0) * k).toInt() else (nav * k).toInt(),
        ).let { if (fh <= 0) GameArea.Hints() else it }
    }

    /** 화면이 멈추면 새 그림이 오지 않는다: keepAliveMs마다 마지막 프레임을 다시 올린다(다수결 표) */
    private fun scheduleKeepAlive() {
        val h = handler ?: return
        h.postDelayed(
            object : Runnable {
                override fun run() {
                    val g = gate ?: return
                    val now = SystemClock.elapsedRealtime()
                    if (g.keepAliveDue(now) && CaptureSession.mailbox.republish(now - startedAt) != null) {
                        g.markSent(now)
                        CaptureSession.flow.onPublished()
                    }
                    logFlow(now)
                    h.postDelayed(this, opts.keepAliveMs / 2)
                }
            },
            opts.keepAliveMs,
        )
    }

    private var lastFlowLog = 0L

    /** 진단 로그(logcat, 태그 UmaCapture): 30초마다 올림·요청·넘김 수, JS 처리가 멈추면 한 번 경고. 그림은 남기지 않는다 */
    private fun logFlow(now: Long) {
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
        if (projection != null) {
            getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification())
        }
    }

    override fun onCreate() {
        super.onCreate()
        OverlayController.addStateListener(refreshNotification)
    }

    override fun onDestroy() {
        OverlayController.removeStateListener(refreshNotification)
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
        CaptureSession.ended(endReason)
        super.onDestroy()
    }

    private fun releaseCapture() {
        try {
            display?.release()
            reader?.close()
            projection?.stop()
        } catch (e: Exception) {
            Log.w(TAG, "release", e)
        }
        display = null
        reader = null
        projection = null
        padded = null
    }

    companion object {
        private const val TAG = "UmaCapture"
        private const val FLOW_LOG_MS = 30_000L
        private const val CHANNEL_ID = "capture"
        private const val NOTIFICATION_ID = 0x7519
        const val ACTION_START = "kr.gongbang.uma.capture.START"
        const val ACTION_STOP = "kr.gongbang.uma.capture.STOP"
        const val ACTION_SHOW_BUBBLE = "kr.gongbang.uma.capture.SHOW_BUBBLE"
        const val ACTION_HIDE_BUBBLE = "kr.gongbang.uma.capture.HIDE_BUBBLE"
        const val EXTRA_RESULT_CODE = "resultCode"
        const val EXTRA_DATA = "data"
        const val EXTRA_FROM_APP = "fromApp"

        fun start(ctx: Context, resultCode: Int, data: Intent, opts: CaptureOptions) {
            val i = Intent(ctx, ScreenCaptureService::class.java)
                .setAction(ACTION_START)
                .putExtra(EXTRA_RESULT_CODE, resultCode)
                .putExtra(EXTRA_DATA, data)
            ctx.startForegroundService(opts.writeTo(i))
        }

        fun stop(ctx: Context) {
            if (!CaptureSession.running && !CaptureSession.pending) return
            ctx.startService(
                Intent(ctx, ScreenCaptureService::class.java).setAction(ACTION_STOP).putExtra(EXTRA_FROM_APP, true),
            )
        }
    }
}
