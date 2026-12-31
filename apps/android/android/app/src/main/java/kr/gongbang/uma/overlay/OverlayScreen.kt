package kr.gongbang.uma.overlay

import android.content.Context
import android.graphics.PixelFormat
import android.os.Build
import android.util.TypedValue
import android.view.Gravity
import android.view.WindowInsets
import android.view.WindowManager
import kr.gongbang.uma.realScreenSize

/** 오버레이 창이 놓이는 화면: 크기·안전 영역·dp 환산과 창 기본 설정. 메인 스레드에서만 쓴다 */
internal class OverlayScreen(private val app: Context, private val wm: WindowManager) {
    fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), app.resources.displayMetrics).toInt()

    fun size(): Pair<Int, Int> = wm.realScreenSize()

    /** 시스템 막대·노치 두께(보이지 않을 때도 자리를 비운다: 몰입 모드 게임에서도 노치를 덮지 않게) */
    fun insets(): OverlayGeometry.Insets {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return insetsBeforeR()
        val i = wm.currentWindowMetrics.windowInsets.getInsetsIgnoringVisibility(
            WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout(),
        )
        return OverlayGeometry.Insets(i.left, i.top, i.right, i.bottom)
    }

    /** Android 10: 창 밖에서 막대 두께를 물을 방법이 없어 시스템 치수와 컷아웃으로 구한다. 가로에서는 내비게이션 바가 오른쪽에 온다 */
    @Suppress("DEPRECATION")
    private fun insetsBeforeR(): OverlayGeometry.Insets {
        val cut = wm.defaultDisplay.cutout
        val (w, h) = size()
        return OverlayGeometry.barInsets(
            portrait = h >= w,
            status = dimenPx("status_bar_height"),
            nav = dimenPx("navigation_bar_height"),
            cutout = OverlayGeometry.Insets(
                cut?.safeInsetLeft ?: 0,
                cut?.safeInsetTop ?: 0,
                cut?.safeInsetRight ?: 0,
                cut?.safeInsetBottom ?: 0,
            ),
        )
    }

    private fun dimenPx(name: String): Int {
        val id = app.resources.getIdentifier(name, "dimen", "android")
        return if (id > 0) app.resources.getDimensionPixelSize(id) else 0
    }

    /** 안전 영역 안으로 */
    fun safe(b: OverlayGeometry.Box): OverlayGeometry.Box {
        val (sw, sh) = size()
        return OverlayGeometry.inset(b, sw, sh, insets())
    }

    /**
     * 포커스를 받지 않고, 창 밖 터치는 게임으로 보내는 오버레이 창. x·y는 화면 전체 기준이다: 막대·노치 자리는 [safe]가 이미
     * 비웠으므로 시스템이 상태 표시줄 두께만큼 한 번 더 내리지 않게 한다(그러면 실제 자리가 계산·가림 영역과 어긋난다).
     */
    fun windowParams(x: Int, y: Int, w: Int, h: Int) = WindowManager.LayoutParams(
        w,
        h,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT,
    ).also {
        it.gravity = Gravity.TOP or Gravity.START
        it.x = x
        it.y = y
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            it.fitInsetsTypes = 0
            it.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        } else {
            it.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
    }
}
