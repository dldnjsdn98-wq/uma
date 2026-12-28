package kr.gongbang.uma.overlay

import kr.gongbang.uma.overlay.OverlayGeometry.Box
import kr.gongbang.uma.overlay.OverlayGeometry.Insets
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PanelPlaceTest {
    /** 화면 폭·높이·막대(px)와 dp 배율. 게임은 막대를 숨기고 노치만 비운다 */
    private class Screen(val name: String, val w: Int, val h: Int, val i: Insets, val k: Float) {
        fun dp(v: Int) = (v * k).toInt()
        val panel = PanelPlace.first(w, h, i, ::dp)

        /** 게임의 가운데 9:16 기둥 폭 */
        val u = minOf(w.toFloat(), (h - i.top) * 9 / 16f)

        /** 선택지 셋(실측): 가운데에서 위로 0.10u부터 아래로. 가운데 기둥의 폭 */
        val choices = Box(((w - u) / 2).toInt(), ((h + i.top) / 2f - 0.10f * u).toInt(), u.toInt(), (0.45f * u).toInt())

        /** 스탯 줄(실측): 아래에서 0.68u */
        val stats = Box(((w - u) / 2).toInt(), (h - i.bottom - 0.68f * u).toInt(), u.toInt(), (0.15f * u).toInt())

        /** 턴·목표·체력 줄(실측) */
        val hud = Box(((w - u) / 2).toInt(), i.top, u.toInt(), (0.26f * u).toInt())

        /** 이벤트 제목 띠(실측) */
        val title = Box(i.left, i.top + (0.27f * u).toInt(), (0.85f * u).toInt(), (0.13f * u).toInt())
    }

    private val short = Screen("16:9", 1080, 1920, Insets(top = 72, bottom = 144), 3f)
    private val long = listOf(
        Screen("19.5:9", 1080, 2340, Insets(top = 90, bottom = 72), 3f),
        Screen("20:9", 1080, 2400, Insets(top = 100, bottom = 126), 2.625f),
        Screen("21:9", 1080, 2520, Insets(top = 100, bottom = 60), 2.625f),
        Screen("폴드 접음", 904, 2316, Insets(top = 90, bottom = 126), 2.625f),
    )
    private val unfolded = Screen("폴드 펼침", 1812, 2176, Insets(top = 90, bottom = 60), 2.625f)
    private val tablet = Screen("태블릿 세로", 1904, 3040, Insets(top = 60, bottom = 60), 2.5f)
    private val landscape = Screen("태블릿 가로", 3040, 1904, Insets(top = 60, bottom = 60), 2.5f)
    private val phoneLandscape = Screen("폰 가로", 2400, 1080, Insets(left = 100, right = 126, top = 63), 2.625f)
    private val all = long + short + unfolded + tablet + landscape + phoneLandscape

    @Test
    fun `어느 화면비에서도 스탯과 선택지를 덮지 않고, 턴과 체력도 보인다`() {
        for (s in all) {
            assertFalse(s.name, s.panel.overlaps(s.choices))
            assertFalse(s.name, s.panel.overlaps(s.stats))
            assertFalse(s.name, s.panel.overlaps(s.hud))
        }
    }

    @Test
    fun `안전 영역 안에 있고 최소 크기를 지킨다`() {
        for (s in all) {
            assertEquals(s.name, s.panel, OverlayGeometry.inset(s.panel, s.w, s.h, s.i))
            assertTrue(s.name, s.panel.w >= s.dp(PanelWindow.MIN_W_DP) && s.panel.h >= s.dp(PanelWindow.MIN_H_DP))
        }
    }

    @Test
    fun `긴 폰·폴드·태블릿에서는 이벤트 제목도 보인다`() {
        for (s in long + unfolded + tablet) assertFalse(s.name, s.panel.overlaps(s.title))
        // 자리가 모자라면 선택지가 아니라 제목을 덮는다
        assertTrue(short.panel.overlaps(short.title))
    }

    @Test
    fun `옆이 넉넉하면 게임 기둥 밖 오른쪽에, 아니면 가운데에 둔다`() {
        for (s in listOf(landscape, phoneLandscape)) assertTrue(s.name, s.panel.x >= (s.w - s.i.right + s.i.left + s.u) / 2)
        for (s in long + short + unfolded + tablet) assertEquals(s.name, s.w / 2f, s.panel.x + s.panel.w / 2f, 1f)
    }
}
