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

    private val onOutlinesLost: () -> Unit = { notifyListeners("outlinesLost", JSObject()) }

    override fun load() {
        OverlayController.onPanelMessage = { json ->
            notifyListeners("message", JSObject().put("message", json))
        }
        OverlayController.onStateChange = { notifyListeners("state", stateObject()) }
        OutlineOverlay.onLost = onOutlinesLost
    }

    override fun handleOnDestroy() {
        OverlayController.onPanelMessage = null
        OverlayController.onStateChange = null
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

    @PluginMethod
    fun show(call: PluginCall) = ui(call) {
        call.resolve(JSObject().put("shown", OverlayController.show(context)))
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
    fun setClickThrough(call: PluginCall) = ui(call) {
        OverlayController.setClickThrough(call.getBoolean("on", false) == true)
        call.resolve()
    }

    /** 게임 화면 위 테두리(TRN-12): outlines [{ rect: { x, y, w, h }, tone, label }], 빈 목록이면 지운다 → { drawn } */
    @PluginMethod
    fun setOutlines(call: PluginCall) = ui(call) {
        val list = call.getArray("outlines")?.toList<org.json.JSONObject>().orEmpty().map { o ->
            val r = o.getJSONObject("rect")
            OutlineRequest(
                r.getDouble("x"),
                r.getDouble("y"),
                r.getDouble("w"),
                r.getDouble("h"),
                required = o.optString("tone") == "required",
                label = o.optString("label").take(LABEL_MAX),
            )
        }
        call.resolve(JSObject().put("drawn", OutlineOverlay.set(context, list)))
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
