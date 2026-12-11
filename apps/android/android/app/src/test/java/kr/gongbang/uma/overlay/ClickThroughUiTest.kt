package kr.gongbang.uma.overlay

import kr.gongbang.uma.overlay.ClickThroughUi.Toast
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ClickThroughUiTest {
    @Test
    fun `클릭 통과 중에는 버블에 테두리를 두르고 아이콘을 흐리게 한다`() {
        assertEquals(ClickThroughUi.BubbleStyle(3, 0.55f), ClickThroughUi.bubble(true))
        assertEquals(ClickThroughUi.BubbleStyle(0, 1f), ClickThroughUi.bubble(false))
    }

    @Test
    fun `처음 켜면 끄는 방법을 한 번, 버블로 바꾸면 상태를, 패널에서 바꾸면 알리지 않는다`() {
        assertEquals(Toast.HOW_TO_OFF, ClickThroughUi.toast(on = true, fromBubble = false, hintShownBefore = false))
        assertEquals(Toast.HOW_TO_OFF, ClickThroughUi.toast(on = true, fromBubble = true, hintShownBefore = false))
        assertNull(ClickThroughUi.toast(on = true, fromBubble = false, hintShownBefore = true))
        assertEquals(Toast.TURNED_ON, ClickThroughUi.toast(on = true, fromBubble = true, hintShownBefore = true))
        assertEquals(Toast.TURNED_OFF, ClickThroughUi.toast(on = false, fromBubble = true, hintShownBefore = true))
        assertNull(ClickThroughUi.toast(on = false, fromBubble = false, hintShownBefore = true))
    }
}
