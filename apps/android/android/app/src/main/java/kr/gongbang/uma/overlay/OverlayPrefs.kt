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
        // 기본은 화면 위쪽: 훈련 버튼(아래)·이벤트 선택지(가운데 아래)를 덜 가린다(실기기 APK 108)
        get() = sp.getFloat("panelY", 0f)
        set(v) = sp.edit().putFloat("panelY", v).apply()
    var panelW: Float
        get() = sp.getFloat("panelW", 0.86f)
        set(v) = sp.edit().putFloat("panelW", v).apply()
    var panelH: Float
        get() = sp.getFloat("panelH", 0.34f)
        set(v) = sp.edit().putFloat("panelH", v).apply()
    /** 클릭 통과를 처음 켰을 때 "버블을 길게 눌러 끄기"를 한 번 알렸는지 */
    var clickThroughHintShown: Boolean
        get() = sp.getBoolean("clickThroughHintShown", false)
        set(v) = sp.edit().putBoolean("clickThroughHintShown", v).apply()
    /** 인식 중에 버블을 끌어서 처음 닫았을 때 "인식은 계속돼요"를 한 번 알렸는지 */
    var closeHintShown: Boolean
        get() = sp.getBoolean("closeHintShown", false)
        set(v) = sp.edit().putBoolean("closeHintShown", v).apply()
    /** 앱 설정의 색 모드(system·light·dark). 앱 화면이 뜨기 전에도 패널이 맞는 색이게 기억한다 */
    var colorMode: String
        get() = sp.getString("colorMode", null) ?: "system"
        set(v) = sp.edit().putString("colorMode", v).apply()
    var opacity: Float
        get() = sp.getFloat("opacity", 0.94f)
        set(v) = sp.edit().putFloat("opacity", v).apply()
}
