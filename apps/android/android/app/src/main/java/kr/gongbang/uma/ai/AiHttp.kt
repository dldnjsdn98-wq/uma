package kr.gongbang.uma.ai

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpRetryException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** 쓴 토큰 수(ai.ts의 AiUsage) */
data class AiUsage(val input: Long, val cached: Long, val output: Long)

/**
 * 이름만 있는 실패(ai.ts의 AiError). 서버가 준 글이나 보낸 내용은 담지 않는다.
 * 원인 예외도 달지 않는다(메시지에 주소 등이 들어 있을 수 있다).
 */
class AiFailure(val code: String, val retryable: Boolean = false, val usage: AiUsage? = null) :
    Exception(code, null, false, false)

const val CLAUDE_ORIGIN = "https://api.anthropic.com"
const val GEMINI_ORIGIN = "https://generativelanguage.googleapis.com"

/** 이름만 다른 상태 번호를 실패로. 5xx만 다시 보낼 수 있다 */
fun failureOfStatus(status: Int): AiFailure = when (status) {
    401, 403 -> AiFailure("bad-key")
    402, 429 -> AiFailure("quota")
    else -> AiFailure("server", retryable = status >= 500)
}

/** 기다리는 요청 하나. 멈추면 연결을 끊고 다시 보내지도 않는다. */
class AiAbort {
    private val latch = CountDownLatch(1)
    private var conn: HttpURLConnection? = null
    private var listener: ((String) -> Unit)? = null

    /** 처음 멈춘 이유만 남는다 */
    @get:Synchronized
    var aborted: String? = null
        private set

    fun abort(why: String) {
        val l = synchronized(this) {
            if (aborted != null) return
            aborted = why
            listener
        }
        latch.countDown()
        l?.invoke(why)
    }

    /** 이미 멈췄으면 바로 부른다 */
    fun onAbort(l: (String) -> Unit) {
        val why = synchronized(this) {
            listener = l
            aborted
        }
        if (why != null) l(why)
    }

    fun disconnect() {
        synchronized(this) { conn }?.disconnect()
    }

    /** 이미 멈췄으면 연결하기 전에 끝낸다 */
    @Synchronized
    fun attach(c: HttpURLConnection) {
        aborted?.let { throw AiFailure(it) }
        conn = c
    }

    @Synchronized
    fun detach() {
        conn = null
    }

    /** 다시 보내기 전의 쉼. 멈추면 바로 끝난다 */
    fun pause(ms: Long) {
        latch.await(ms, TimeUnit.MILLISECONDS)
    }
}

/** body가 null이면 답을 끝까지 받지 못한 것 */
class AiResponse(val status: Int, val body: String?)

/**
 * 정해진 두 주소로만 보낸다. 다른 주소로 넘기는 응답은 따라가지 않고, 쿠키·캐시·기기 정보(Dalvik User-Agent)를 붙이지 않는다.
 * @param open 시험에서 기기 안의 가짜 서버로 돌리는 자리. 주소 검사 뒤에 부른다
 */
class AiHttp(private val open: (URL) -> HttpURLConnection = { it.openConnection() as HttpURLConnection }) {
    fun send(url: String, headers: Map<String, String>, body: String?, abort: AiAbort): AiResponse {
        val target = URL(url)
        if (!allowed(target) || !HEADERS.containsAll(headers.keys)) throw AiFailure("server")
        val conn = open(target)
        try {
            conn.instanceFollowRedirects = false
            conn.useCaches = false
            // 전체 제한 시간은 AiService가 연결을 끊어 지킨다. 이것은 스레드가 남지 않게 하는 안전장치다
            conn.connectTimeout = SOCKET_TIMEOUT_MS
            conn.readTimeout = SOCKET_TIMEOUT_MS
            conn.setRequestProperty("user-agent", "uma-gongbang")
            conn.setRequestProperty("accept", "application/json")
            for ((k, v) in headers) conn.setRequestProperty(k, v)
            abort.attach(conn)
            val status = try {
                if (body != null) {
                    val bytes = body.toByteArray(Charsets.UTF_8)
                    conn.requestMethod = "POST"
                    conn.doOutput = true
                    // 길이를 정해 두면 시스템이 끊긴 연결에서 몰래 다시 보내지 못한다(요금이 두 번 나가지 않게)
                    conn.setFixedLengthStreamingMode(bytes.size)
                    // 연결을 맺는 동안의 disconnect()는 듣지 않는다. 그 사이에 멈췄으면 질문을 보내지 않는다
                    conn.connect()
                    abort.attach(conn)
                    conn.outputStream.use { it.write(bytes) }
                }
                conn.responseCode
            } catch (e: HttpRetryException) {
                return AiResponse(e.responseCode(), null)
            } catch (e: IOException) {
                throw AiFailure("offline", retryable = true)
            }
            // -1: HTTP가 아닌 답
            if (status < 0) throw AiFailure("offline", retryable = true)
            val text = try {
                (if (status >= 400) conn.errorStream else conn.inputStream)?.use(::readLimited)
            } catch (e: IOException) {
                null
            }
            return AiResponse(status, text)
        } finally {
            abort.detach()
            conn.disconnect()
        }
    }

    private fun readLimited(input: InputStream): String? {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(16 * 1024)
        while (true) {
            val n = input.read(buf)
            if (n < 0) return out.toString("UTF-8")
            if (out.size() + n > MAX_RESPONSE_BYTES) return null
            out.write(buf, 0, n)
        }
    }

    companion object {
        private const val SOCKET_TIMEOUT_MS = 70_000
        private const val MAX_RESPONSE_BYTES = 8 * 1024 * 1024
        private val HEADERS = setOf("anthropic-version", "content-type", "x-api-key", "x-goog-api-key")
        private val HOSTS = setOf(CLAUDE_ORIGIN, GEMINI_ORIGIN).map { URL(it).host }.toSet()

        fun allowed(u: URL): Boolean =
            u.protocol == "https" && u.host in HOSTS && u.port == -1 && u.userInfo == null
    }
}
