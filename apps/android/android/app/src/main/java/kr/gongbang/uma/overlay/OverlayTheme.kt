package kr.gongbang.uma.overlay

import android.content.Context
import android.content.res.Configuration

/**
 * 버블·패널의 밝기. 앱 설정에서 고정한 값(light·dark)이 먼저고, 아니면 시스템을 따른다(D342).
 * 앱 컨텍스트의 '테마'는 켤 때의 밝기로 남을 수 있어 보지 않고, 늘 새 값인 '설정'(uiMode)만 본다.
 */
internal class OverlayTheme(private val app: Context, private val prefs: OverlayPrefs) {
    val dark: Boolean get() = isDark(prefs.colorMode, app.resources.configuration.uiMode)

    /** 지금 밝기의 색을 읽는 컨텍스트. 밝기가 바뀌면 옛 색으로 남으므로 칠할 때마다 새로 얻는다 */
    fun context(): Context = app.createConfigurationContext(
        Configuration().apply { uiMode = if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO },
    )

    companion object {
        fun isDark(mode: String?, uiMode: Int): Boolean = when (mode) {
            "light" -> false
            "dark" -> true
            else -> uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        }
    }
}
