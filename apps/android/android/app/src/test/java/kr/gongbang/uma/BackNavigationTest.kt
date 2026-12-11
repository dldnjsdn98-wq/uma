package kr.gongbang.uma

import kr.gongbang.uma.BackNavigation.Action
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BackNavigationTest {
    @Test
    fun `떠 있는 층을 닫았으면 거기서 멈추고, 아니면 이전 화면, 첫 화면이면 기본 동작`() {
        assertEquals(Action.HANDLED_BY_PAGE, BackNavigation.decide(pageHandled = true, canGoBack = true))
        assertEquals(Action.HANDLED_BY_PAGE, BackNavigation.decide(pageHandled = true, canGoBack = false))
        assertEquals(Action.GO_BACK, BackNavigation.decide(pageHandled = false, canGoBack = true))
        assertEquals(Action.DEFAULT, BackNavigation.decide(pageHandled = false, canGoBack = false))
    }

    @Test
    fun `evaluateJavascript 결과 해석`() {
        assertTrue(BackNavigation.pageHandled("true"))
        assertFalse(BackNavigation.pageHandled("false"))
        assertFalse(BackNavigation.pageHandled("null"))
        assertFalse(BackNavigation.pageHandled(null))
    }

    @Test
    fun `스크립트는 ui의 uma back 이벤트를 쓴다`() {
        assertTrue(BackNavigation.SCRIPT.contains("'uma:back'"))
        assertTrue(BackNavigation.SCRIPT.contains("cancelable:true"))
    }
}
