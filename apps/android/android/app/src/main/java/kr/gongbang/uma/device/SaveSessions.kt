package kr.gongbang.uma.device

import java.io.OutputStream

/**
 * 큰 파일을 조각으로 저장하는 세션들(저장 위치 고르기 → 조각 쓰기 → 끝). 백업 ZIP(사진 많음)을
 * base64 한 덩어리로 넘기면 JS 문자열·브리지 JSON·디코드 버퍼가 겹쳐 메모리를 몇 배로 쓴다.
 * 안드로이드 API 없음(JVM 테스트): 스트림과 위치(uri 문자열)만 다룬다.
 */
class SaveSessions(private val newToken: () -> String, private val maxOpen: Int = 2) {
    private class Session(val out: OutputStream, val uri: String) {
        var bytes = 0L
    }

    private val open = LinkedHashMap<String, Session>()

    /** 새 세션. 열린 세션이 maxOpen개면 가장 오래된 것을 실패로 닫는다(버려진 세션이 쌓이지 않게) */
    @Synchronized
    fun start(out: OutputStream, uri: String): Pair<String, String?> {
        var dropped: String? = null
        if (open.size >= maxOpen) {
            val (t, s) = open.entries.first()
            open.remove(t)
            runCatching { s.out.close() }
            dropped = s.uri
        }
        val token = newToken()
        open[token] = Session(out, uri)
        return token to dropped
    }

    /** 조각 쓰기. 모르는 token이면 false */
    @Synchronized
    fun write(token: String, chunk: ByteArray): Boolean {
        val s = open[token] ?: return false
        s.out.write(chunk)
        s.bytes += chunk.size
        return true
    }

    data class Finished(val uri: String, val bytes: Long, val ok: Boolean)

    /** 끝: 스트림을 닫는다. ok=false면 호출한 쪽이 uri의 반쯤 쓴 파일을 지운다. 모르는 token이면 null */
    @Synchronized
    fun finish(token: String, ok: Boolean): Finished? {
        val s = open.remove(token) ?: return null
        val closed = runCatching { s.out.close() }.isSuccess
        return Finished(s.uri, s.bytes, ok && closed)
    }

    /** 끝낸 결과. CANCELED는 부른 쪽이 그만둔 것, FAILED는 저장하려 했는데 파일이 되지 않은 것 */
    enum class End { SAVED, CANCELED, FAILED }

    /** 끝내고, 파일이 되지 않았으면 반쯤 쓴 파일을 [delete]로 지운다 */
    fun end(token: String, ok: Boolean, delete: (String) -> Unit): End {
        val f = finish(token, ok)
        if (f != null && !f.ok) delete(f.uri)
        return if (!ok) End.CANCELED else if (f?.ok == true) End.SAVED else End.FAILED
    }

    @get:Synchronized
    val openCount: Int get() = open.size
}
