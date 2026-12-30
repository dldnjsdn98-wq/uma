package kr.gongbang.uma.overlay

import kotlin.math.max
import kotlin.math.min
import kr.gongbang.uma.overlay.OverlayGeometry.Box
import kr.gongbang.uma.overlay.OverlayGeometry.Insets

/** 버블 옆 한 줄(T26)을 버블의 어느 쪽에 둘지(안드로이드 API 없음, JVM 단위 테스트) */
object LinePlace {
    enum class Side { LEFT, RIGHT, BELOW, ABOVE }

    /** covers: 어디에 두어도 피할 자리와 겹쳐, 가장 덜 겹치는 쪽에 두었다 */
    data class Place(val box: Box, val side: Side, val covers: Boolean)

    /**
     * 화면 안쪽 옆 → 아래 → 위 → 바깥쪽 옆 차례로, 안전 영역에 들어가고 [avoid]와 겹치지 않는 첫 자리. 지금 있는 쪽([now])이
     * 아직 괜찮으면 그대로 둔다: 버블을 끄는 동안이나 읽는 자리가 조금 바뀔 때 이리저리 뛰지 않는다.
     * [soft]는 되도록 피할 자리(게임의 단추 이름)다. [avoid]를 똑같이 덜 덮는 쪽 가운데서만 견주고, 덮어도 covers가 아니다.
     */
    fun of(
        bubble: Box,
        w: Int,
        h: Int,
        avoid: List<Box>,
        screenW: Int,
        screenH: Int,
        i: Insets,
        gap: Int,
        now: Side? = null,
        soft: List<Box> = emptyList(),
    ): Place {
        val right = bubble.x + bubble.w / 2 >= screenW / 2
        val order = if (right) listOf(Side.LEFT, Side.BELOW, Side.ABOVE, Side.RIGHT) else listOf(Side.RIGHT, Side.BELOW, Side.ABOVE, Side.LEFT)
        val y = bubble.y + (bubble.h - h) / 2
        val x = if (right) bubble.x + bubble.w - w else bubble.x
        val places = (listOfNotNull(now) + order).distinct().map { side ->
            val at = when (side) {
                Side.LEFT -> Box(bubble.x - gap - w, y, w, h)
                Side.RIGHT -> Box(bubble.x + bubble.w + gap, y, w, h)
                Side.BELOW -> Box(x, bubble.y + bubble.h + gap, w, h)
                Side.ABOVE -> Box(x, bubble.y - gap - h, w, h)
            }
            side to OverlayGeometry.inset(at, screenW, screenH, i)
        }
        val fits = places.filter { !it.second.overlaps(bubble) }.ifEmpty { places }
        fun over(b: Box, areas: List<Box>) = areas.sumOf { shared(b, it) }
        val least = fits.minOf { over(it.second, avoid) }
        val best = fits.filter { over(it.second, avoid) == least }
        val softest = best.minOf { over(it.second, soft) }
        // 지금 자리와 차이가 작으면 옮기지 않는다
        val stay = best.firstOrNull { it.first == now && over(it.second, soft) <= softest + w.toLong() * h / SOFT_SLACK }
        val (side, box) = stay ?: best.first { over(it.second, soft) == softest }
        return Place(box, side, avoid.any { it.overlaps(box) })
    }

    /** 되도록 피할 자리를 한 줄의 1/8만큼까지 더 덮어도 지금 자리를 지킨다 */
    private const val SOFT_SLACK = 8

    /**
     * 까닭까지 적은 큰 상자를 둘 만한지: 읽는 자리도, 되도록 피할 자리도 덮지 않는다. 이미 보이는 중([shown])이면
     * 되도록 피할 자리는 1/8까지 덮어도 둔다(크기가 이리저리 바뀌지 않게).
     */
    fun roomy(box: Box, avoid: List<Box>, soft: List<Box>, shown: Boolean): Boolean =
        avoid.none { it.overlaps(box) } && soft.sumOf { shared(box, it) } <= if (shown) box.w.toLong() * box.h / SOFT_SLACK else 0

    /**
     * 버블 바로 옆에 까닭 상자가 들어가지 않을 때: 버블과 같은 가장자리를 따라 위아래로 밀어 가장 가까운 빈자리에 둔다(D403).
     * 버블과의 틈은 화면 높이의 1/4까지다. 지금 자리([held])가 아직 비었고 그 안이면 옮기지 않는다: 버블을 끌 때 튀지 않는다.
     * 없으면 null.
     */
    fun slid(
        bubble: Box,
        w: Int,
        h: Int,
        avoid: List<Box>,
        soft: List<Box>,
        screenW: Int,
        screenH: Int,
        i: Insets,
        gap: Int,
        held: Box? = null,
    ): Place? {
        val x = if (bubble.x + bubble.w / 2 >= screenW / 2) bubble.x + bubble.w - w else bubble.x
        fun place(y: Int) = OverlayGeometry.inset(Box(x, y, w, h), screenW, screenH, i)
        /** 버블과의 틈. 겹치면 음수 */
        fun away(b: Box) = max(bubble.y - (b.y + b.h), b.y - (bubble.y + bubble.h))
        fun side(b: Box) = if (b.y < bubble.y) Side.ABOVE else Side.BELOW
        fun fits(b: Box, shown: Boolean) = away(b) in gap..screenH / 4 && roomy(b, avoid, soft, shown)
        held?.let { place(it.y) }?.takeIf { fits(it, shown = true) }?.let { return Place(it, side(it), covers = false) }
        // 가장 가까운 빈자리는 버블이나 막는 자리에 맞닿은 곳이다
        val ys = listOf(bubble.y - gap - h, bubble.y + bubble.h + gap) + (avoid + soft).flatMap { listOf(it.y - h, it.y + it.h) }
        val best = ys.map(::place).filter { fits(it, shown = false) }.minByOrNull(::away) ?: return null
        return Place(best, side(best), covers = false)
    }

    private fun shared(a: Box, b: Box): Long {
        val w = min(a.x + a.w, b.x + b.w) - max(a.x, b.x)
        val h = min(a.y + a.h, b.y + b.h) - max(a.y, b.y)
        return if (w > 0 && h > 0) w.toLong() * h else 0
    }
}

/** 한 줄에 보일 글자와 접힘(안드로이드 API 없음). 읽는 자리를 덮을 수밖에 없으면 잠깐만 보이고 접는다 */
class LineText {
    var text: String? = null
        private set
    private var folded = false

    /** 지금 보일 글자. 접었거나 없으면 null */
    val shown: String? get() = text.takeUnless { folded }

    /** 접힌 뒤 덮지 않는 자리가 생긴 때 */
    private var freeSince: Long? = null

    /** 앱이 보냈다. 접은 글자가 그대로 다시 오면 접힌 채 둔다. null로 지운 뒤에 온 것은 새 글자다 */
    fun offer(t: String?) {
        if (t != text) unfold()
        text = t
    }

    fun fold() {
        folded = true
        freeSince = null
    }

    private fun unfold() {
        folded = false
        freeSince = null
    }

    /**
     * 자리를 다시 쟀다. free = 읽는 자리를 덮지 않는 자리가 있다. 접힌 글자는 그런 자리가 [BACK_MS] 동안 이어지면 다시 편다(D384):
     * 화면이 바뀌는 사이 읽는 자리가 잠깐 비어도 깜박이지 않는다.
     * @return 지금 보여도 되는지
     */
    fun recheck(free: Boolean, now: Long): Boolean {
        if (!folded) return true
        if (!free) {
            freeSince = null
            return false
        }
        val since = freeSince ?: now.also { freeSince = it }
        if (now - since >= BACK_MS) unfold()
        return !folded
    }

    companion object {
        /** 접힌 글자를 다시 펴기 전에, 덮지 않는 자리가 이만큼 이어져야 한다 */
        const val BACK_MS = 600L
    }
}

/**
 * 까닭(둘째 줄)을 보일지(안드로이드 API 없음). 큰 상자가 들어갈 자리가 없으면 바로 빼고, 다시 넣는 것은 그런 자리가
 * [LineText.BACK_MS] 동안 이어진 뒤다: 자리가 비었다 막혔다 해도 두 모양을 오가지 않는다(D403).
 */
class LineDetail {
    /** null = 새 글자라 아직 정하지 않았다 */
    private var on: Boolean? = null
    private var freeSince: Long? = null

    val shown: Boolean get() = on == true

    /** 자리가 생겨 넣기를 기다리는 중이다. 조금 뒤에 다시 재야 한다 */
    val waiting: Boolean get() = freeSince != null

    /** 새 글자는 자리가 있으면 기다리지 않고 까닭까지 보인다 */
    fun reset() {
        on = null
        freeSince = null
    }

    /** 자리를 다시 쟀다. free = 큰 상자를 둘 자리가 있다. 읽는 자리를 몰라 알 수 없으면 null이고, 지금 모양을 지킨다 */
    fun recheck(free: Boolean?, now: Long): Boolean {
        val since = freeSince
        when {
            free != true -> {
                freeSince = null
                if (free == false) on = false
            }
            on == null -> on = true
            on == false && since == null -> freeSince = now
            on == false && since != null && now - since >= LineText.BACK_MS -> {
                on = true
                freeSince = null
            }
        }
        return shown
    }
}

/** 한글이 낱말 가운데서 줄이 바뀌지 않게 글자 사이에 잇는 표시(U+2060)를 넣는다 */
fun keepWords(s: String): String = s.replace(Regex("(?<=[가-힣])(?=[가-힣])"), "\u2060")
