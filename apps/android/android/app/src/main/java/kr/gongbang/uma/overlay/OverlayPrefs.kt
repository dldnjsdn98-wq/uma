package kr.gongbang.uma.overlay

import android.content.Context
import android.content.SharedPreferences
import kr.gongbang.uma.capture.FrameGate

/** 버블·패널의 자리와 크기·투명도 기억(SharedPreferences, 기기 안) */
class OverlayPrefs(private val sp: SharedPreferences) {
    constructor(ctx: Context) : this(ctx.getSharedPreferences("uma_overlay", Context.MODE_PRIVATE))

    private val narrow = Spot(wide = false)
    private val wide = Spot(wide = true)

    init {
        // 자리를 하나만 기억하던 때의 값은 두 모양이 함께 쓰던 것이다: 처음 한 번 펼친 화면 쪽에도 옮겨 적는다
        if (!sp.getBoolean("shapes", false)) {
            val e = sp.edit().putBoolean("shapes", true)
            for (k in SPOT_KEYS) if (sp.contains(k)) e.putFloat(k + WIDE, sp.getFloat(k, 0f))
            e.apply()
        }
    }

    /** 이 화면에서의 자리. 폴드를 접은 화면과 펼친 화면은 따로 기억하고, 회전은 같은 자리를 쓴다(T24) */
    fun at(screenW: Int, screenH: Int): Spot = if (FrameGate.isWide(screenW, screenH)) wide else narrow

    inner class Spot internal constructor(private val wide: Boolean) {
        private fun key(name: String) = if (wide) name + WIDE else name

        var bubbleX: Float
            get() = sp.getFloat(key("bubbleX"), 1f)
            set(v) = sp.edit().putFloat(key("bubbleX"), v).apply()
        var bubbleY: Float
            get() = sp.getFloat(key("bubbleY"), 0.3f)
            set(v) = sp.edit().putFloat(key("bubbleY"), v).apply()
        /** 패널을 옮기거나 크기를 바꾼 적이 있는지. 없으면 자리와 크기를 화면비로 정한다(PanelPlace) */
        val panelPlaced: Boolean
            get() = sp.contains(key("panelX"))
        var panelX: Float
            get() = sp.getFloat(key("panelX"), 0.5f)
            set(v) = sp.edit().putFloat(key("panelX"), v).apply()
        var panelY: Float
            get() = sp.getFloat(key("panelY"), 0f)
            set(v) = sp.edit().putFloat(key("panelY"), v).apply()
        /** 옮기기만 한 옛 사용자는 크기가 저장돼 있지 않다: 그때의 기본 크기를 그대로 쓴다 */
        var panelW: Float
            get() = sp.getFloat(key("panelW"), 0.86f)
            set(v) = sp.edit().putFloat(key("panelW"), v).apply()
        var panelH: Float
            get() = sp.getFloat(key("panelH"), 0.34f)
            set(v) = sp.edit().putFloat(key("panelH"), v).apply()
    }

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

    private companion object {
        /** 펼친 화면(정사각형에 가까운 화면)의 칸 이름 뒤에 붙인다. 나머지는 옛 이름 그대로다 */
        const val WIDE = "@wide"
        val SPOT_KEYS = listOf("bubbleX", "bubbleY", "panelX", "panelY", "panelW", "panelH")
    }
}
