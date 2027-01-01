package kr.gongbang.uma.overlay

import android.os.Handler
import android.os.Looper
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/** JS ↔ 떠 있는 버블·패널(@uma/platform AndroidOverlayBridge). 창 조작은 모두 메인 스레드에서 한다. */
@CapacitorPlugin(name = "Overlay")
class OverlayPlugin : Plugin() {
    private val main = Handler(Looper.getMainLooper())

    private val onPanelMessage: (String) -> Unit = { json -> notifyListeners("message", JSObject().put("message", json)) }
    private val onStateChange: () -> Unit = { notifyListeners("state", stateObject()) }
    private val onOutlinesLost: () -> Unit = { notifyListeners("outlinesLost", JSObject()) }

    override fun load() {
        OverlayController.onPanelMessage = onPanelMessage
        OverlayController.onStateChange = onStateChange
        OutlineOverlay.onLost = onOutlinesLost
    }

    override fun handleOnDestroy() {
        // 새 화면이 먼저 뜬 뒤에 불릴 수 있다: 새 화면이 건 연결은 지우지 않는다(D292)
        if (OverlayController.onPanelMessage === onPanelMessage) OverlayController.onPanelMessage = null
        if (OverlayController.onStateChange === onStateChange) OverlayController.onStateChange = null
        if (OutlineOverlay.onLost === onOutlinesLost) OutlineOverlay.onLost = null
    }

    private fun ui(call: PluginCall, block: () -> Unit) {
        main.post {
            try {
                block()
            } catch (e: Exception) {
                call.reject(e.message ?: "overlay", e)
            }
        }
    }

    private fun stateObject() = JSObject()
        .put("permitted", OverlayController.permitted(context))
        .put("shown", OverlayController.shown)
        .put("expanded", OverlayController.isExpanded)
        .put("clickThrough", OverlayController.isClickThrough)

    @PluginMethod
    fun state(call: PluginCall) = ui(call) { call.resolve(stateObject()) }

    @PluginMethod
    fun requestPermission(call: PluginCall) {
        if (OverlayController.permitted(context)) {
            call.resolve(JSObject().put("permitted", true))
            return
        }
        startActivityForResult(call, OverlayController.permissionIntent(context), "onPermission")
    }

    @ActivityCallback
    private fun onPermission(call: PluginCall?, result: ActivityResult) {
        call?.resolve(JSObject().put("permitted", OverlayController.permitted(context)))
    }

    /** whileCapturing: 앱이 스스로 띄울 때. 공유가 끝났으면 띄우지 않는다 */
    @PluginMethod
    fun show(call: PluginCall) = ui(call) {
        val shown = if (call.getBoolean("whileCapturing", false) == true) OverlayController.showWhileCapturing(context) else OverlayController.show(context)
        call.resolve(JSObject().put("shown", shown))
    }

    @PluginMethod
    fun hide(call: PluginCall) = ui(call) {
        OverlayController.hide()
        call.resolve()
    }

    @PluginMethod
    fun setBadge(call: PluginCall) = ui(call) {
        OverlayController.setBadge(call.getString("text"))
        call.resolve()
    }

    @PluginMethod
    fun setExpanded(call: PluginCall) = ui(call) {
        OverlayController.setExpanded(call.getBoolean("expanded", false) == true)
        call.resolve()
    }

    @PluginMethod
    fun setOpacity(call: PluginCall) = ui(call) {
        OverlayController.setOpacity((call.getDouble("opacity") ?: 1.0).toFloat())
        call.resolve()
    }

    @PluginMethod
    fun setColorMode(call: PluginCall) = ui(call) {
        OverlayController.setColorMode(context, call.getString("mode") ?: "system")
        call.resolve()
    }

    @PluginMethod
    fun setClickThrough(call: PluginCall) = ui(call) {
        OverlayController.setClickThrough(call.getBoolean("on", false) == true)
        call.resolve()
    }

    /** 게임 화면 위 테두리(TRN-12): outlines [{ rect: { x, y, w, h }, tone, label, tag? }], 빈 목록이면 지운다 → { drawn } */
    @PluginMethod
    fun setOutlines(call: PluginCall) = ui(call) {
        val list = call.getArray("outlines")?.toList<org.json.JSONObject>().orEmpty().map { o ->
            val r = o.getJSONObject("rect")
            OutlineRequest(
                r.getDouble("x"),
                r.getDouble("y"),
                r.getDouble("w"),
                r.getDouble("h"),
                OutlineTone.of(o.optString("tone")),
                o.optString("label").take(LABEL_MAX),
                o.optJSONObject("tag")?.let { t -> doubleArrayOf(t.getDouble("x"), t.getDouble("y"), t.getDouble("w"), t.getDouble("h")) },
            )
        }
        call.resolve(JSObject().put("drawn", OutlineOverlay.set(context, list)))
    }

    /** 버블 옆 한 줄(T26): line { text, detail?, avoid: [[x, y, w, h]], soft: [[…]] }, 없으면 지운다 → { shown } */
    @PluginMethod
    fun setBubbleLine(call: PluginCall) = ui(call) {
        val line = call.getObject("line")
        fun boxes(name: String): List<DoubleArray> {
            val list = line?.optJSONArray(name) ?: return emptyList()
            return (0 until list.length()).map { i -> list.getJSONArray(i).let { a -> DoubleArray(4, a::getDouble) } }
        }
        val text = line?.optString("text")?.ifBlank { null }
        call.resolve(JSObject().put("shown", OverlayController.setLine(text, boxes("avoid"), boxes("soft"), line?.optString("detail")?.ifBlank { null })))
    }

    private companion object {
        const val LABEL_MAX = 8
    }

    @PluginMethod
    fun post(call: PluginCall) = ui(call) {
        call.getString("message")?.let { OverlayController.postToPanel(it) }
        call.resolve()
    }
}
