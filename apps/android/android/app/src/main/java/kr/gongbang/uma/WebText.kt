package kr.gongbang.uma

import android.content.res.Configuration
import android.webkit.WebView
import kotlin.math.roundToInt

/** WebView는 만들 때만 기기의 글자 크기를 읽는다: 떠 있는 동안 바뀌면 우리가 전한다 */
object WebText {
    fun zoom(fontScale: Float): Int = (fontScale * 100).roundToInt()

    fun follow(web: WebView, config: Configuration) {
        web.settings.textZoom = zoom(config.fontScale)
    }
}
