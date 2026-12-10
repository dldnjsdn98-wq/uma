package kr.gongbang.uma.overlay

import android.content.Context

/** 버블 위치·패널 크기·위치·투명도 기억(SharedPreferences, 기기 안) */
class OverlayPrefs(ctx: Context) {
    private val sp = ctx.getSharedPreferences("uma_overlay", Context.MODE_PRIVATE)

    var bubbleX: Float
        get() = sp.getFloat("bubbleX", 1f)
        set(v) = sp.edit().putFloat("bubbleX", v).apply()
    var bubbleY: Float
        get() = sp.getFloat("bubbleY", 0.3f)
        set(v) = sp.edit().putFloat("bubbleY", v).apply()
    var panelX: Float
        get() = sp.getFloat("panelX", 0.5f)
        set(v) = sp.edit().putFloat("panelX", v).apply()
    var panelY: Float
        get() = sp.getFloat("panelY", 0.15f)
        set(v) = sp.edit().putFloat("panelY", v).apply()
    var panelW: Float
        get() = sp.getFloat("panelW", 0.86f)
        set(v) = sp.edit().putFloat("panelW", v).apply()
    var panelH: Float
        get() = sp.getFloat("panelH", 0.42f)
        set(v) = sp.edit().putFloat("panelH", v).apply()
    var opacity: Float
        get() = sp.getFloat("opacity", 0.94f)
        set(v) = sp.edit().putFloat("opacity", v).apply()
}
