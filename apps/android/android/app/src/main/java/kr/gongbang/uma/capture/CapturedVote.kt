package kr.gongbang.uma.capture

/**
 * 프레임마다 본 "우리 패널이 찍혔는지"를 모아 이번 공유의 판정으로 삼는다(안드로이드 API 없음, JVM 단위 테스트).
 * 공유 방식(전체 화면·앱 하나)은 캡처 도중에 바뀌지 않는다. 그래서 '찍힘'은 한 번 보면 믿고, '찍히지 않음'으로 되돌리는 것은
 * [NEED]번 이어질 때만 한다: 패널 색·자리가 바뀌는 순간의 늦은 그림 한두 장 때문에 패널의 글자를 게임 화면으로 읽지 않게.
 */
class CapturedVote {
    var value: Boolean? = null
        private set
    private var misses = 0

    /** seen = 이 프레임에서 본 것. null이면 알 수 없음(판정을 그대로 둔다) */
    fun offer(seen: Boolean?): Boolean? {
        when (seen) {
            null -> Unit
            true -> {
                misses = 0
                value = true
            }
            false -> if (value != true || ++misses >= NEED) {
                misses = 0
                value = false
            }
        }
        return value
    }

    companion object {
        const val NEED = 3
    }
}
