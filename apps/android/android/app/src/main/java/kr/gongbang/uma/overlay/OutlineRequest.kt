package kr.gongbang.uma.overlay

/** 테두리의 뜻. 색은 OutlineOverlay가 고른다 */
enum class OutlineTone {
    REQUIRED, TARGET, ADVICE;

    companion object {
        fun of(name: String): OutlineTone = when (name) {
            "required" -> REQUIRED
            "advice" -> ADVICE
            else -> TARGET
        }
    }
}

/** JS가 보낸 테두리 하나. 좌표는 마지막으로 보낸 프레임 기준 0~1 (@uma/platform OverlayOutline). tag = 표시 글자를 둘 자리(x, y, w, h) */
class OutlineRequest(
    val x: Double,
    val y: Double,
    val w: Double,
    val h: Double,
    val tone: OutlineTone,
    val label: String,
    val tag: DoubleArray? = null,
)
