package kr.gongbang.uma

import android.os.Build
import android.util.DisplayMetrics
import android.view.WindowManager

/** 시스템 막대까지 포함한 화면 전체 크기(px). 오버레이 자리와 캡처 프레임을 같은 기준으로 맞추려고 함께 쓴다 */
internal fun WindowManager.realScreenSize(): Pair<Int, Int> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val b = currentWindowMetrics.bounds
        b.width() to b.height()
    } else {
        val m = DisplayMetrics()
        @Suppress("DEPRECATION")
        defaultDisplay.getRealMetrics(m)
        m.widthPixels to m.heightPixels
    }
