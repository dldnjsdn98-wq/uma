package kr.gongbang.uma.quick

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GameFrontTest {
    private val calls = mutableListOf<String>()

    private fun go(front: Boolean = true, back: Boolean = true, find: () -> String?, start: (String) -> Unit = {}) =
        GameFront.go(
            front,
            { GameFront.open(find) { calls += "open $it"; start(it) } },
            { back.also { calls += "back" } },
        )

    @Test
    fun opensInstalledGameWithoutLeaving() {
        assertTrue(go(find = { "game" }))
        assertEquals(listOf("open game"), calls)
    }

    @Test
    fun leavesWhenGameIsMissing() {
        assertTrue(go(find = { null }))
        assertEquals(listOf("back"), calls)
    }

    @Test
    fun leavesWhenGameCannotBeOpened() {
        assertTrue(go(find = { "game" }, start = { throw SecurityException() }))
        assertTrue(go(find = { throw IllegalStateException() }))
        assertEquals(listOf("open game", "back", "back"), calls)
    }

    /** 앱 하나만 공유하면 시스템이 그 앱을 이미 앞에 띄웠다 */
    @Test
    fun doesNotCoverAnotherAppAlreadyInFront() {
        assertTrue(go(front = false, find = { "game" }))
        assertEquals(listOf("back"), calls)
    }

    @Test
    fun tellsWhenNothingWorked() {
        assertFalse(go(back = false, find = { null }))
    }

    /** Android 11부터 매니페스트에 적은 앱만 보인다. 설치된 앱 전체를 보는 권한은 쓰지 않는다 */
    @Test
    fun manifestLooksOnlyForTheGame() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        val queries = manifest.substringAfter("<queries>").substringBefore("</queries>")
        assertEquals(listOf(GameFront.PACKAGE), Regex("""android:name="([^"]+)"""").findAll(queries).map { it.groupValues[1] }.toList())
        assertFalse(manifest.contains("android.permission.QUERY_ALL_PACKAGES"))
    }
}
