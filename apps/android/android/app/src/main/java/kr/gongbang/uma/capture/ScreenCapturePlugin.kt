package kr.gongbang.uma.capture

import android.app.Activity
import android.media.projection.MediaProjectionManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSArray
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

    /** 허락 창이 떠 있는 동안의 시작 요청들. 첫 요청이 창을 띄우고 나머지는 같은 답을 받는다(메인 스레드) */
    private val asking = ArrayList<PluginCall>()

    override fun handleOnDestroy() {
        CaptureSession.removeEndListener(onEnd)
    }

    @PluginMethod
    fun start(call: PluginCall) {
        main.post { ask(call) }
    }

    /**
     * 이미 공유 중이면 그 공유를 함께 쓴다. 허락 창은 한 번에 하나만 띄운다: Capacitor는 마지막 요청만 기억해
     * 창을 겹쳐 띄우면 앞 요청이 영영 답을 받지 못한다
     */
    private fun ask(call: PluginCall) {
        if (CaptureSession.joinable) {
            call.resolve(JSObject().put("started", true))
            return
        }
        asking.add(call)
        if (asking.size > 1) return
        try {
            val mpm = context.getSystemService(MediaProjectionManager::class.java)
            startActivityForResult(call, mpm.createScreenCaptureIntent(), "onConsent")
        } catch (e: Exception) {
            answer { it.reject(START_FAILED, e) }
        }
    }

    private fun answer(reply: (PluginCall) -> Unit) {
        val calls = asking.toList()
        asking.clear()
        calls.forEach(reply)
    }

    @ActivityCallback
    private fun onConsent(call: PluginCall?, result: ActivityResult) {
        // 화면이 다시 만들어져 요청을 잃었다: 받을 쪽이 없으니 시작하지 않는다
        if (call == null) return answer { it.resolve(JSObject().put("started", false)) }
        val data = result.data
        if (result.resultCode != Activity.RESULT_OK || data == null) {
            answer { it.resolve(JSObject().put("started", false)) }
            return
        }
        // 화면이 다시 만들어지는 사이 다른 허락으로 이미 시작했다
        if (CaptureSession.joinable) return answer { it.resolve(JSObject().put("started", true)) }
        val opts = CaptureOptions.of(
            call.getInt("maxWidth"),
            call.getDouble("fps"),
            call.getString("format"),
            call.getInt("quality"),
            call.getDouble("diffThreshold"),
            call.getDouble("keepAliveMs")?.toLong(),
            call.getBoolean("areaCandidates"),
        )
        val session = CaptureSession.starting()
        try {
            ScreenCaptureService.start(context, session, result.resultCode, data, opts)
            answer { it.resolve(JSObject().put("started", true)) }
        } catch (e: Exception) {
            CaptureSession.ended(session, "error")
            answer { it.reject(START_FAILED, e) }
        }
    }

    @PluginMethod
    fun nextFrame(call: PluginCall) {
        val afterSeq = call.getInt("afterSeq") ?: 0
        val timeoutMs = (call.getInt("timeoutMs") ?: 1500).coerceIn(50, 10_000).toLong()
        if (!CaptureSession.active) {
            // 종료 알림(ended)을 듣기 전에 끝났을 수 있다: 물어볼 때마다 끝났다고 답한다
            call.resolve(JSObject().put("ended", CaptureSession.lastEnd))
            return
        }
        CaptureSession.flow.onRequest(SystemClock.elapsedRealtime())
        val waiter = CaptureSession.mailbox.await(afterSeq) { f ->
            if (f != null) CaptureSession.flow.onDelivered()
            val out = JSObject()
            if (f != null) out.put("frame", frameJson(f))
            call.resolve(out)
        }
        main.postDelayed({ CaptureSession.mailbox.timeout(waiter) }, timeoutMs)
    }

    private fun frameJson(f: FrameMailbox.Frame): JSObject {
        val o = JSObject()
            .put("seq", f.seq)
            .put("at", f.at)
            .put("width", f.width)
            .put("height", f.height)
            .put("mime", f.mime)
            .put("data", f.data)
            .put("appInFront", f.appInFront)
        f.areaNote?.let { o.put("areaNote", it) }
        if (f.held > 0) o.put("held", f.held)
        if (f.occlusions.isNotEmpty()) o.put("occlusions", rectsJson(f.occlusions))
        if (f.candidates.isNotEmpty()) o.put("candidates", rectsJson(f.candidates))
        f.area?.let {
            o.put("area", rectJson(it))
            o.put("fullWidth", f.fullWidth).put("fullHeight", f.fullHeight)
        }
        return o
    }

    private fun rectJson(r: GameArea.Rect): JSObject =
        JSObject().put("x", r.x).put("y", r.y).put("width", r.w).put("height", r.h)

    private fun rectsJson(rects: List<GameArea.Rect>): JSArray {
        val list = JSArray()
        rects.forEach { list.put(rectJson(it)) }
        return list
    }

    /** 비슷한 프레임 거르기를 ms 동안 멈춘다. 캡처 중이 아니면 아무 일도 하지 않는다 */
    @PluginMethod
    fun passSimilar(call: PluginCall) {
        CaptureSession.passSimilar?.invoke((call.getInt("ms") ?: 0).toLong())
        call.resolve()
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
        CaptureSession.area?.let { out.put("area", rectJson(it)) }
        call.resolve(out)
    }

    @PluginMethod
    fun isRunning(call: PluginCall) {
        call.resolve(JSObject().put("running", CaptureSession.running))
    }

    private companion object {
        const val START_FAILED = "캡처를 시작하지 못했어요"
    }
}
