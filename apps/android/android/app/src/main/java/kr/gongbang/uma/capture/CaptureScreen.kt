package kr.gongbang.uma.capture

import android.content.Context
import android.hardware.display.DisplayManager
import android.os.Build
import android.view.Display
import android.view.WindowManager

/** 캡처하는 화면의 크기와 시스템 막대·컷아웃 두께 */
internal class CaptureScreen(private val ctx: Context) {
    /** 단일 앱 캡처(Android 14+)에서 알려 준 내용 크기. 없으면 화면 크기 */
    var contentSize: Pair<Int, Int>? = null

    fun size(): Pair<Int, Int> {
        contentSize?.let { return it }
        val wm = ctx.getSystemService(WindowManager::class.java)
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

    /** 시스템 막대·컷아웃 두께(화면 픽셀) → frameW×frameH 프레임의 픽셀 */
    fun barHints(frameW: Int, frameH: Int): GameArea.Hints {
        val (sw, sh) = size()
        val cutout = try {
            ctx.getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY)?.cutout
        } catch (e: Exception) {
            null
        }
        return GameArea.barHints(
            screenW = sw,
            screenH = sh,
            status = maxOf(dimenPx("status_bar_height"), cutout?.safeInsetTop ?: 0),
            nav = dimenPx("navigation_bar_height"),
            cutoutLeft = cutout?.safeInsetLeft ?: 0,
            cutoutRight = cutout?.safeInsetRight ?: 0,
            frameW = frameW,
            frameH = frameH,
        )
    }

    private fun dimenPx(name: String): Int {
        val id = ctx.resources.getIdentifier(name, "dimen", "android")
        return if (id > 0) ctx.resources.getDimensionPixelSize(id) else 0
    }
}
