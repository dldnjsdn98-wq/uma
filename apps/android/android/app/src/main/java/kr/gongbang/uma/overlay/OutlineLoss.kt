package kr.gongbang.uma.overlay

/**
 * 네이티브가 스스로 지운(또는 그리지 못한) 테두리를 언제 앱에 다시 그려 달라고 알릴지(안드로이드 API 없음, JVM 단위 테스트).
 * 지운 순간이 아니라 **다시 그릴 수 있게 된 때** 한 번만 알린다: 지운 순간에는 화면 크기를 몰라 다시 보내도 실패한다.
 * 옛 테두리를 스스로 되살리지는 않는다 — 그 사이 목록이 바뀌었을 수 있다.
 */
class OutlineLoss {
    /** 앱이 그려 두길 바라는데 화면에 없는 상태. 캡처 스레드가 읽는다 */
    @Volatile
    var waiting = false
        private set

    /** 앱이 테두리를 보냈다: 빈 목록이면 더 바라는 것이 없고, 그리지 못했으면 기다린다 */
    fun requested(empty: Boolean, drawn: Boolean) {
        waiting = !empty && !drawn
    }

    /** 네이티브가 스스로 지웠다(가려짐·회전·창을 잃음). had: 지울 때 테두리가 있었는지 */
    fun lost(had: Boolean) {
        if (had) waiting = true
    }

    /** 인식이 끝났거나 앱 화면이 없어졌다: 알릴 곳이 없다 */
    fun forget() {
        waiting = false
    }

    /** 프레임을 보낸 뒤 확인한다. 이번에 알려야 하면 true */
    fun ready(canDraw: Boolean): Boolean {
        if (!waiting || !canDraw) return false
        waiting = false
        return true
    }
}
