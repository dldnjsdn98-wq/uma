package kr.gongbang.uma.device

import java.io.ByteArrayOutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SaveSessionsTest {
    private class Closing : ByteArrayOutputStream() {
        var closed = false
        override fun close() {
            closed = true
        }
    }

    private fun sessions(): SaveSessions {
        var n = 0
        return SaveSessions({ "t${++n}" })
    }

    @Test
    fun writesChunksInOrderAndClosesOnFinish() {
        val s = sessions()
        val out = Closing()
        val (t, dropped) = s.start(out, "content://doc/1")
        assertNull(dropped)
        assertTrue(s.write(t, byteArrayOf(1, 2)))
        assertTrue(s.write(t, byteArrayOf(3)))
        assertEquals(SaveSessions.Finished("content://doc/1", 3, true), s.finish(t, ok = true))
        assertArrayEquals(byteArrayOf(1, 2, 3), out.toByteArray())
        assertTrue(out.closed)
        assertEquals(0, s.openCount)
    }

    @Test
    fun unknownTokenIsRejectedAndFailedFinishReportsUriToDelete() {
        val s = sessions()
        assertFalse(s.write("nope", byteArrayOf(1)))
        assertNull(s.finish("nope", ok = true))
        val (t, _) = s.start(Closing(), "content://doc/2")
        s.write(t, byteArrayOf(9))
        val f = s.finish(t, ok = false)!!
        assertFalse(f.ok)
        assertEquals("content://doc/2", f.uri)
        // 끝난 세션에는 더 쓰지 못한다
        assertFalse(s.write(t, byteArrayOf(1)))
    }

    @Test
    fun abandonedSessionsAreDroppedBeyondTheLimit() {
        val s = sessions()
        val first = Closing()
        s.start(first, "content://doc/a")
        s.start(Closing(), "content://doc/b")
        val (_, dropped) = s.start(Closing(), "content://doc/c")
        assertEquals("content://doc/a", dropped)
        assertTrue(first.closed)
        assertEquals(2, s.openCount)
    }
}
