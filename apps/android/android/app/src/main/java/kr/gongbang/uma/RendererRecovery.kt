package kr.gongbang.uma

/** 앱 화면 렌더러가 죽었을 때 화면을 다시 만들지 판단(안드로이드 API 없음, JVM 단위 테스트) */
object RendererRecovery {
    /** 이보다 빨리 죽으면 다시 만들어도 또 죽는다고 본다 */
    const val MIN_ALIVE_MS = 10_000L

    fun shouldRecreate(aliveMs: Long): Boolean = aliveMs >= MIN_ALIVE_MS
}
