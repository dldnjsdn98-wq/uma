package kr.gongbang.uma

import android.content.Context
import android.util.AttributeSet
import android.view.View
import com.getcapacitor.CapacitorWebView

/**
 * 화면을 읽는 동안에는 앱이 뒤로 가도(게임이 앞) WebView 페이지를 '보이는 중'으로 둔다.
 *
 * 앱 창이 안 보이면 WebView(Chromium)는 페이지를 hidden으로 바꾸고 타이머를 묶는다: 1초에 한 번, 5분 뒤에는
 * 1분에 한 번까지(intensive wake-up throttling). 인식 파이프라인은 setTimeout으로 양보하는 곳이 있어
 * 게임을 앞에 두면 처리가 거의 멈췄다(실기기: 8분에 프레임 5장). 캡처 중에만 창 가시성을 VISIBLE로 넘긴다.
 * 실제로 그리지는 않으므로(창이 화면에 없음) 렌더링 비용은 늘지 않는다. 캡처가 끝나면 실제 값으로 돌린다.
 */
class KeepVisibleWebView(context: Context, attrs: AttributeSet?) : CapacitorWebView(context, attrs) {
    private var realWindowVisibility = View.VISIBLE

    var keepVisible = false
        set(v) {
            if (field == v) return
            field = v
            super.onWindowVisibilityChanged(PageVisibility.effective(realWindowVisibility, v))
        }

    override fun onWindowVisibilityChanged(visibility: Int) {
        realWindowVisibility = visibility
        super.onWindowVisibilityChanged(PageVisibility.effective(visibility, keepVisible))
    }
}
