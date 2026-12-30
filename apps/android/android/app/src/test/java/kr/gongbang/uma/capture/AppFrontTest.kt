package kr.gongbang.uma.capture

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppFrontTest {
    @Test
    fun `앱을 연 적이 없으면 뒤에 있다`() {
        assertFalse(AppFront().at(0))
        assertFalse(AppFront().at(50_000))
    }

    @Test
    fun `앞에 나오면 바로, 뒤로 가면 사라지는 움직임이 끝난 뒤에 바뀐다`() {
        val f = AppFront()
        f.resumed()
        assertTrue(f.at(10_000))
        f.paused(10_000, split = false)
        assertTrue(f.at(10_000 + AppFront.LEAVE_MS - 1))
        assertFalse(f.at(10_000 + AppFront.LEAVE_MS))
        // 뒤이어 오는 onStop은 시각을 미루지 않는다
        f.stopped(12_000)
        assertFalse(f.at(12_000))
        f.resumed()
        assertTrue(f.at(12_100))
    }

    @Test
    fun `화면 분할로 함께 보이는 동안은 앞에 있고, 완전히 가려지면 뒤다`() {
        val f = AppFront()
        f.resumed()
        f.paused(1_000, split = true)
        assertTrue(f.at(60_000))
        f.stopped(60_000)
        assertFalse(f.at(60_000 + AppFront.LEAVE_MS))
    }

    @Test
    fun `우리 앱이 화면을 다 차지한 동안만 덮은 것으로 본다`() {
        val f = AppFront()
        assertFalse(f.covers)
        f.resumed()
        assertTrue(f.covers)
        f.paused(1_000, split = false) // 게임으로 돌아가는 순간 바로
        assertFalse(f.covers)
        // 화면 분할이면 게임도 함께 보인다
        f.resumed(split = true)
        assertFalse(f.covers)
        f.paused(2_000, split = true)
        assertFalse(f.covers)
        f.resumed()
        assertTrue(f.covers)
    }
}
