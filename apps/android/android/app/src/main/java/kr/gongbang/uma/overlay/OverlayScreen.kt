package kr.gongbang.uma.overlay

import android.content.Context
import android.graphics.PixelFormat
import android.os.Build
import android.util.TypedValue
import android.view.Gravity
import android.view.WindowInsets
import android.view.WindowManager

/** 오버레이 창이 놓이는 화면: 크기·안전 영역·dp 환산과 창 기본 설정. 메인 스레드에서만 쓴다 */
internal class OverlayScreen(private val app: Context, val wm: WindowManager) {
    fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), app.resources.displayMetrics).toInt()

    fun size(): Pair<Int, Int> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val b = wm.currentWindowMetrics.bounds
            b.width() to b.height()
        } else {
            val m = android.util.DisplayMetrics()
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(m)
            m.widthPixels to m.heightPixels
        }

    /** 시스템 막대·노치 두께(보이지 않을 때도 자리를 비운다: 몰입 모드 게임에서도 노치를 덮지 않게) */
    fun insets(): OverlayGeometry.Insets {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return OverlayGeometry.Insets()
        val i = wm.currentWindowMetrics.windowInsets.getInsetsIgnoringVisibility(
            WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout(),
        )
        return OverlayGeometry.Insets(i.left, i.top, i.right, i.bottom)
    }

    /** 안전 영역 안으로 */
    fun safe(b: OverlayGeometry.Box): OverlayGeometry.Box {
        val (sw, sh) = size()
        return OverlayGeometry.inset(b, sw, sh, insets())
    }

    /** 포커스를 받지 않고, 창 밖 터치는 게임으로 보내는 오버레이 창 */
    fun windowParams(x: Int, y: Int, w: Int, h: Int) = WindowManager.LayoutParams(
        w,
        h,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
        PixelFormat.TRANSLUCENT,
    ).also {
        it.gravity = Gravity.TOP or Gravity.START
        it.x = x
        it.y = y
    }
}
