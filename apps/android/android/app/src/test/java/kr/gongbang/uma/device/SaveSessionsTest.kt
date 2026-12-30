package kr.gongbang.uma.device

import java.io.ByteArrayOutputStream
import java.io.IOException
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

    /** 저장 공간이 없으면 마지막 조각은 닫을 때 실패한다 */
    private class FailsOnClose : ByteArrayOutputStream() {
        override fun close() = throw IOException("no space")
    }

    @Test
    fun failedCloseIsAFailureNotACancelAndDeletesTheFile() {
        val s = sessions()
        val deleted = mutableListOf<String>()
        val (t, _) = s.start(FailsOnClose(), "content://doc/full")
        s.write(t, byteArrayOf(1))
        assertEquals(SaveSessions.End.FAILED, s.end(t, ok = true) { deleted += it })
        assertEquals(listOf("content://doc/full"), deleted)
        assertEquals(0, s.openCount)
    }

    @Test
    fun savingALostSessionIsAFailure() {
        assertEquals(SaveSessions.End.FAILED, sessions().end("nope", ok = true) { error("nothing to delete") })
    }

    @Test
    fun endKeepsSavedFilesAndCleansUpCanceledOnes() {
        val s = sessions()
        val deleted = mutableListOf<String>()
        val (saved, _) = s.start(Closing(), "content://doc/saved")
        assertEquals(SaveSessions.End.SAVED, s.end(saved, ok = true) { deleted += it })
        val (canceled, _) = s.start(FailsOnClose(), "content://doc/canceled")
        assertEquals(SaveSessions.End.CANCELED, s.end(canceled, ok = false) { deleted += it })
        assertEquals(SaveSessions.End.CANCELED, s.end(canceled, ok = false) { deleted += it })
        assertEquals(listOf("content://doc/canceled"), deleted)
    }
}
