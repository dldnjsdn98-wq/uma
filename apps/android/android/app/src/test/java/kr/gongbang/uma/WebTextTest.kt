package kr.gongbang.uma

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WebTextTest {
    @Test
    fun `기기의 글자 크기를 웹 화면의 퍼센트로`() {
        assertEquals(listOf(85, 100, 115, 130, 200), listOf(0.85f, 1f, 1.15f, 1.3f, 2f).map(WebText::zoom))
    }

    /** 빠지면 그 설정을 바꿀 때 앱 화면이 다시 만들어져 읽기가 끊긴다 */
    @Test
    fun `육성 중에 바뀔 수 있는 설정은 화면을 다시 만들지 않는다`() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        val handled = Regex("""android:configChanges="([^"]+)"""").find(manifest)!!.groupValues[1].split('|')
        val needed = listOf("fontScale", "fontWeightAdjustment", "density", "uiMode", "colorMode", "orientation", "screenSize", "smallestScreenSize", "screenLayout")
        assertTrue((needed - handled.toSet()).toString(), handled.containsAll(needed))
    }
}
