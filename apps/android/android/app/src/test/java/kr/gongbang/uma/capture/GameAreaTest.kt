package kr.gongbang.uma.capture

import kr.gongbang.uma.capture.GameArea.Hints
import kr.gongbang.uma.capture.GameArea.Rect
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.random.Random

/** 합성 프레임: 무늬 있는 게임 화면 + 상태 표시줄 + 내비게이션 바 + 레터박스 조합 */
class GameAreaTest {
    private val W = 180
    private val H = 420

    private fun argb(r: Int, g: Int, b: Int) = (0xff shl 24) or (r shl 16) or (g shl 8) or b

    private fun frame(
        game: Rect,
        statusBar: Int = 0,
        statusColor: Int = argb(0, 0, 0),
        iconColor: Int = argb(240, 240, 240),
        navBar: Int = 0,
        navColor: Int = argb(0, 0, 0),
        seed: Int = 1,
    ): IntArray {
        val rnd = Random(seed)
        val px = IntArray(W * H) { argb(0, 0, 0) } // 바깥은 검은 레터박스
        for (y in game.y until game.y + game.h) for (x in game.x until game.x + game.w)
            px[y * W + x] = argb(60 + rnd.nextInt(180), 60 + rnd.nextInt(180), 60 + rnd.nextInt(180))
        // 상태 표시줄: 한 색 + 왼쪽 시계·오른쪽 아이콘(가로 25%)
        for (y in 0 until statusBar) for (x in 0 until W) {
            val icon = (x in 6..24 || x in W - 30 until W - 6) && y in statusBar / 4 until statusBar * 3 / 4
            px[y * W + x] = if (icon) iconColor else statusColor
        }
        // 내비게이션 바: 한 색 + 가운데 제스처 막대(가로 30%, 2줄)
        for (y in H - navBar until H) for (x in 0 until W) {
            val pill = x in W * 35 / 100 until W * 65 / 100 && y in H - navBar / 2 - 1..H - navBar / 2
            px[y * W + x] = if (pill) argb(240, 240, 240) else navColor
        }
        return px
    }

    @Test
    fun `레터박스 없는 전체 화면 게임은 그대로`() {
        val px = frame(Rect(0, 0, W, H))
        assertEquals(Rect(0, 0, W, H), GameArea.detect(px, W, H, Hints(top = 10, bottom = 12)))
    }

    @Test
    fun `검은 내비게이션 바(제스처 막대)는 걷고, 위 상태 표시줄 두께 안의 검은 띠는 남긴다`() {
        // 전체 화면 공유는 상태 표시줄 자리를 검게 칠해 보낸다: 게임이 가려진 것이지 밀린 게 아니라 비율을 지킨다
        val px = frame(Rect(0, 10, W, H - 22), statusBar = 10, navBar = 12)
        val e = GameArea.explain(px, W, H, Hints(top = 10, bottom = 12))
        assertEquals(Rect(0, 0, W, H - 12), e.rect)
        assertEquals(10, e.top.kept)
        assertEquals("아래 12(검정 10·막대 2) 위 10(검정 막대 10, 남김)", GameArea.note(e))
    }

    @Test
    fun `위 힌트 안 순검정 줄은 남기고 안전 영역 후보로 보낸다(전체 화면 공유, 실기기 숫자)`() {
        // 720×1148 프레임 위 32줄이 순검정(상태 표시줄 자리), 힌트 32
        val w = 72
        val h = 115
        val px = IntArray(w * h) { i -> if (i / w < 3) argb(0, 0, 0) else argb(120 + (i % 13), 135, 150) }
        val e = GameArea.explain(px, w, h, Hints(top = 3))
        assertEquals(Rect(0, 0, w, h), e.rect)
        assertEquals("위 3(검정 막대 3, 남김)", GameArea.note(e))
        assertEquals(Rect(0, 3, w, h - 3), GameArea.safeArea(3, if (e.rect.y > 0) e.rect else null, w, h))
        // 힌트보다 두꺼운 검은 띠(진짜 레터박스)는 자른다
        val thick = IntArray(w * h) { i -> if (i / w < 12) argb(0, 0, 0) else argb(120 + (i % 13), 135, 150) }
        assertEquals(Rect(0, 12, w, h - 12), GameArea.detect(thick, w, h, Hints(top = 3)))
        // 힌트가 없으면(모르면) 예전처럼 검은 띠를 자른다
        assertEquals(Rect(0, 3, w, h - 3), GameArea.detect(px, w, h))
    }

    @Test
    fun `밝은 단색 상태 표시줄은 게임 헤더 띠와 구별이 안 돼 힌트가 있어도 걷지 않는다`() {
        val px = frame(Rect(0, 10, W, H - 10), statusBar = 10, statusColor = argb(230, 230, 235), iconColor = argb(20, 20, 20))
        assertEquals(Rect(0, 0, W, H), GameArea.detect(px, W, H, Hints(top = 10)))
    }

    @Test
    fun `어두워진 게임 장면(밝기 30 안팎)은 검은 레터박스로 보지 않는다`() {
        val px = frame(Rect(0, 0, W, H))
        for (y in 0 until 60) for (x in 0 until W) px[y * W + x] = argb(28 + x % 5, 28, 30)
        assertEquals(Rect(0, 0, W, H), GameArea.detect(px, W, H, Hints(top = 10, bottom = 12)))
    }

    @Test
    fun `위아래·좌우 검은 레터박스를 걷어 낸다(힌트 없이도)`() {
        val game = Rect(12, 40, W - 24, H - 80)
        assertEquals(game, GameArea.detect(frame(game), W, H))
    }

    @Test
    fun `상태 표시줄 + 레터박스 + 내비게이션 바 조합`() {
        val game = Rect(0, 30, W, H - 60)
        val px = frame(game, statusBar = 10, navBar = 12)
        assertEquals(game, GameArea.detect(px, W, H, Hints(top = 10, bottom = 12)))
    }

    @Test
    fun `힌트가 없으면 색 있는 띠는 게임 머리줄일 수 있어 걷지 않는다`() {
        val px = frame(Rect(0, 10, W, H - 10), statusBar = 10, statusColor = argb(230, 230, 235), iconColor = argb(20, 20, 20))
        assertEquals(Rect(0, 0, W, H), GameArea.detect(px, W, H))
    }

    @Test
    fun `거의 다 검은 화면(로딩)은 자르지 않는다`() {
        val px = IntArray(W * H) { argb(0, 0, 0) }
        assertEquals(Rect(0, 0, W, H), GameArea.detect(px, W, H, Hints(top = 10, bottom = 12)))
    }

    @Test
    fun `진단 문구는 가장자리마다 걷은 줄 수와 이유(검정·막대)를 보인다`() {
        val game = Rect(0, 30, W, H - 60)
        val e = GameArea.explain(frame(game, statusBar = 10, navBar = 12), W, H, Hints(top = 10, bottom = 12))
        assertEquals("위 30(검정 25·막대 5) 아래 30(검정 28·막대 2)", GameArea.note(e))
        // 축소 프레임(1/4)에서 찾았으면 원본 줄 수로 환산
        assertEquals("위 120(검정 100·막대 20) 아래 120(검정 112·막대 8)", GameArea.note(e, scale = 4.0))
        val full = GameArea.explain(frame(Rect(0, 0, W, H)), W, H, Hints(top = 10))
        assertEquals("가장자리 띠 없음", GameArea.note(full))
        val black = GameArea.explain(IntArray(W * H) { argb(0, 0, 0) }, W, H)
        assertEquals("자르지 않음", GameArea.note(black))
    }

    /** 폴드 펼침: 좌우를 배경 아트(어둡고 부드러운 그라데이션)로 채우고, 가운데에 밝은 세로 UI 기둥 */
    private fun unfolded(w: Int, h: Int, pillarX: Int, pillarW: Int, seed: Int = 3): IntArray {
        val rnd = Random(seed)
        val px = IntArray(w * h)
        for (y in 0 until h) for (x in 0 until w) {
            val v = 50 + (x * 30 / w) + (y * 20 / h)
            px[y * w + x] = argb(v, v + 5, v + 15)
        }
        // 기둥: 8px 덩어리마다 다른 밝은 색(열 사이 밝기 차는 덩어리 경계에서만, 기둥 경계보다 작다)
        for (y in 0 until h) {
            var x = pillarX
            while (x < pillarX + pillarW) {
                val c = 180 + rnd.nextInt(60)
                for (k in x until minOf(x + 8, pillarX + pillarW)) px[y * w + k] = argb(c, c, c - 10)
                x += 8
            }
        }
        return px
    }

    @Test
    fun `넓은 화면은 가운데 9대16 기둥을 후보로 내고 경계로 x를 보정한다(자르지는 않는다)`() {
        val w = 180
        val h = 200 // 폭/높이 0.9(폴드 펼침)
        val pw = (h * 9 / 16) // 112
        val x = (w - pw) / 2 + 6 // 가운데에서 조금 비켜 있음
        val e = GameArea.explain(unfolded(w, h, x, pw), w, h, findPillar = true)
        assertEquals(GameArea.Pillar(x, pw, true), e.pillar)
        assertEquals(Rect(0, 0, w, h), e.rect)
        assertEquals("기둥 40+112(경계 보정)", GameArea.note(e))
    }

    @Test
    fun `경계가 흐리면 가운데 정렬 기둥, 세로 화면은 기둥을 내지 않는다`() {
        val w = 180
        val h = 200
        val flat = IntArray(w * h) { i -> argb(120 + (i % 7), 120, 120) }
        val e = GameArea.explain(flat, w, h, findPillar = true)
        assertEquals(GameArea.Pillar((w - 112) / 2, 112, false), e.pillar)
        assertNull(GameArea.explain(frame(Rect(0, 0, W, H)), W, H, findPillar = true).pillar)
        // 기본은 찾지 않는다
        assertNull(GameArea.explain(flat, w, h).pillar)
    }

    @Test
    fun `축소 프레임에서 찾은 영역을 원본 크기로`() {
        assertEquals(Rect(0, 40, 720, 1560), GameArea.scale(Rect(0, 10, 180, 390), 180, 420, 720, 1680))
    }

    @Test
    fun `같은 값이 이어져야 고정하고, 고정 뒤에는 흔들리지 않으며 reset으로 다시 찾는다`() {
        val s = GameArea.Stabilizer(need = 3, tol = 2)
        assertNull(s.offer(Rect(0, 10, 180, 400)))
        assertNull(s.offer(Rect(0, 11, 180, 399)))
        assertEquals(Rect(0, 10, 180, 400), s.offer(Rect(1, 10, 179, 400)))
        assertEquals(Rect(0, 10, 180, 400), s.offer(Rect(0, 60, 180, 300)))
        s.reset()
        assertNull(s.offer(Rect(0, 0, 420, 180)))
    }

    @Test
    fun `안전 영역 후보는 상태 표시줄 두께만큼 위를 뺀다(이미 잘랐으면 남은 만큼만)`() {
        // 접은 화면 1080×2520을 720×1680으로 받음, 상태 표시줄 101px → 67px
        assertEquals(Rect(0, 67, 720, 1613), GameArea.safeArea(67, null, 720, 1680))
        // 위를 40 잘랐으면 27만
        assertEquals(Rect(0, 27, 720, 1613), GameArea.safeArea(67, Rect(0, 40, 720, 1640), 720, 1640))
        // 이미 다 잘랐거나 두께가 없으면 없음, 너무 크면(1/4 이상) 없음
        assertNull(GameArea.safeArea(67, Rect(0, 67, 720, 1613), 720, 1613))
        assertNull(GameArea.safeArea(0, null, 720, 1680))
        assertNull(GameArea.safeArea(500, null, 720, 1680))
    }

    private fun hints(screenW: Int, screenH: Int, frameW: Int, frameH: Int) = GameArea.barHints(
        screenW, screenH, status = 100, nav = 50, cutoutLeft = 20, cutoutRight = 40, frameW = frameW, frameH = frameH,
    )

    @Test
    fun `막대 힌트 - 세로면 위아래, 가로면 위와 오른쪽에 내비게이션 바를 프레임 크기로 줄여 넣는다`() {
        assertEquals(GameArea.Hints(top = 50, bottom = 25, left = 10, right = 20), hints(1000, 2000, 500, 1000))
        assertEquals(GameArea.Hints(top = 50, bottom = 0, left = 10, right = 25), hints(2000, 1000, 1000, 500))
        assertEquals(GameArea.Hints(), hints(1000, 2000, 500, 0))
    }

    @Test
    fun `원본 프레임 사각형을 잘린 프레임 안으로 옮긴다`() {
        val r = Rect(100, 0, 500, 1000)
        assertEquals(r, GameArea.toSent(r, null, 720, 1600))
        assertEquals(Rect(90, 0, 500, 900), GameArea.toSent(r, Rect(10, 40, 700, 900), 700, 900))
        assertEquals(Rect(699, 0, 1, 900), GameArea.toSent(Rect(900, 0, 50, 1000), Rect(10, 40, 700, 900), 700, 900))
    }
}
