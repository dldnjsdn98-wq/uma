package kr.gongbang.uma.capture

import android.app.Activity
import android.media.projection.MediaProjectionManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * JS ↔ 화면 캡처(@uma/platform AndroidCaptureBridge). 프레임은 JS가 nextFrame으로 당겨 간다.
 * 프레임 데이터는 메모리에서 JS로만 넘기고 저장·전송하지 않는다.
 */
@CapacitorPlugin(name = "ScreenCapture")
class ScreenCapturePlugin : Plugin() {
    private val main = Handler(Looper.getMainLooper())
    private val onEnd: (String) -> Unit = { reason ->
        notifyListeners("ended", JSObject().put("reason", reason))
    }

    override fun load() {
        CaptureSession.addEndListener(onEnd)
    }

    override fun handleOnDestroy() {
        CaptureSession.removeEndListener(onEnd)
    }

    @PluginMethod
    fun start(call: PluginCall) {
        if (CaptureSession.running || CaptureSession.pending) {
            call.resolve(JSObject().put("started", true))
            return
        }
        val mpm = context.getSystemService(MediaProjectionManager::class.java)
        startActivityForResult(call, mpm.createScreenCaptureIntent(), "onConsent")
    }

    @ActivityCallback
    private fun onConsent(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val data = result.data
        if (result.resultCode != Activity.RESULT_OK || data == null) {
            call.resolve(JSObject().put("started", false))
            return
        }
        val opts = CaptureOptions.of(
            call.getInt("maxWidth"),
            call.getDouble("fps"),
            call.getString("format"),
            call.getInt("quality"),
            call.getDouble("diffThreshold"),
            call.getDouble("keepAliveMs")?.toLong(),
            call.getBoolean("areaCandidates"),
        )
        CaptureSession.starting()
        try {
            ScreenCaptureService.start(context, result.resultCode, data, opts)
            call.resolve(JSObject().put("started", true))
        } catch (e: Exception) {
            CaptureSession.ended("error")
            call.reject("캡처를 시작하지 못했어요", e)
        }
    }

    @PluginMethod
    fun nextFrame(call: PluginCall) {
        val afterSeq = call.getInt("afterSeq") ?: 0
        val timeoutMs = (call.getInt("timeoutMs") ?: 1500).coerceIn(50, 10_000).toLong()
        if (!CaptureSession.running && !CaptureSession.pending) {
            call.resolve(JSObject())
            return
        }
        CaptureSession.flow.onRequest(SystemClock.elapsedRealtime())
        val waiter = CaptureSession.mailbox.await(afterSeq) { f ->
            if (f != null) CaptureSession.flow.onDelivered()
            val out = JSObject()
            if (f != null) {
                out.put(
                    "frame",
                    JSObject()
                        .put("seq", f.seq)
                        .put("at", f.at)
                        .put("width", f.width)
                        .put("height", f.height)
                        .put("mime", f.mime)
                        .put("data", f.data)
                        .also { o ->
                            f.areaNote?.let { o.put("areaNote", it) }
                            if (f.held > 0) o.put("held", f.held)
                            if (f.occlusions.isNotEmpty()) {
                                val list = com.getcapacitor.JSArray()
                                for (c in f.occlusions) {
                                    list.put(JSObject().put("x", c.x).put("y", c.y).put("width", c.w).put("height", c.h))
                                }
                                o.put("occlusions", list)
                            }
                            if (f.candidates.isNotEmpty()) {
                                val list = com.getcapacitor.JSArray()
                                for (c in f.candidates) {
                                    list.put(JSObject().put("x", c.x).put("y", c.y).put("width", c.w).put("height", c.h))
                                }
                                o.put("candidates", list)
                            }
                            f.area?.let { a ->
                                o.put("area", JSObject().put("x", a.x).put("y", a.y).put("width", a.w).put("height", a.h))
                                o.put("fullWidth", f.fullWidth).put("fullHeight", f.fullHeight)
                            }
                        },
                )
            }
            call.resolve(out)
        }
        main.postDelayed({ CaptureSession.mailbox.timeout(waiter) }, timeoutMs)
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        ScreenCaptureService.stop(context)
        call.resolve()
    }

    @PluginMethod
    fun stats(call: PluginCall) {
        val s = CaptureSession.stats
        val out = JSObject().put("frames", s.frames).put("black", s.black).put("width", s.width).put("height", s.height).put("held", s.held)
        val fl = CaptureSession.flow.snapshot(SystemClock.elapsedRealtime())
        out.put("published", fl.published).put("requests", fl.requests).put("delivered", fl.delivered)
        CaptureSession.area?.let { a ->
            out.put("area", JSObject().put("x", a.x).put("y", a.y).put("width", a.w).put("height", a.h))
        }
        call.resolve(out)
    }

    @PluginMethod
    fun isRunning(call: PluginCall) {
        call.resolve(JSObject().put("running", CaptureSession.running))
    }
}
