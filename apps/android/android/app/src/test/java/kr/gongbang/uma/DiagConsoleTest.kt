package kr.gongbang.uma

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DiagConsoleTest {
    @Test
    fun keepsOnlyDiagnosticLines() {
        val line = "UmaCapture frame id=12 kind=support-list"
        assertEquals(line, DiagConsole.line(line))
        for (other in listOf(null, "", "Unexpected token in \"UmaCapture x\"", "native UmaAi.setKey", "UmaCaptured")) {
            assertNull(DiagConsole.line(other))
        }
    }
}
