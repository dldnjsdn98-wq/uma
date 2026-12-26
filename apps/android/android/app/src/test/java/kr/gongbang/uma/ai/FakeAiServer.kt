package kr.gongbang.uma.ai

import java.io.BufferedInputStream
import java.io.DataInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread
import org.json.JSONObject

/** 기기 안(127.0.0.1)의 가짜 서버. 진짜 주소로 가는 요청은 모두 이리로 돌린다(실제 키·인터넷 없음). */
class FakeAiServer : AutoCloseable {
    class Seen(val host: String, val method: String, val path: String, val headers: Map<String, String>, val body: String)

    /** 답 하나. null이면 답하지 않고 연결을 끊는다 */
    class Reply(val status: Int, val body: String, val headers: String = "", val hang: Boolean = false, val cut: Boolean = false)

    val seen = CopyOnWriteArrayList<Seen>()

    /** 순서대로 쓰는 답. 하나 남으면 계속 쓴다 */
    @Volatile
    var replies: List<Reply?> = listOf(Reply(500, "{}"))

    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val open = CopyOnWriteArrayList<Socket>()

    @Volatile
    private var realHost = ""

    val http = AiHttp { url ->
        realHost = url.host
        URL("http://127.0.0.1:${server.localPort}${url.file}").openConnection() as HttpURLConnection
    }

    init {
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val s = try {
                    server.accept()
                } catch (e: Exception) {
                    break
                }
                open += s
                thread(isDaemon = true) { runCatching { answer(s) } }
            }
        }
    }

    private fun answer(s: Socket) {
        val input = BufferedInputStream(s.getInputStream())
        val (method, path) = line(input).split(" ")
        val headers = generateSequence { line(input).ifEmpty { null } }
            .associate { it.substringBefore(":").lowercase() to it.substringAfter(":").trim() }
        val bytesIn = ByteArray(headers["content-length"]?.toInt() ?: 0)
        DataInputStream(input).readFully(bytesIn)
        val body = String(bytesIn, Charsets.UTF_8)
        val reply = synchronized(this) {
            seen += Seen(realHost, method, path, headers, body)
            replies.first().also { if (replies.size > 1) replies = replies.drop(1) }
        }
        if (reply == null) return s.close()
        if (reply.hang) return
        val bytes = reply.body.toByteArray()
        val length = if (reply.cut) bytes.size + 10 else bytes.size
        s.getOutputStream().apply {
            write("HTTP/1.1 ${reply.status} X\r\nContent-Length: $length\r\nConnection: close\r\n${reply.headers}\r\n".toByteArray())
            write(bytes)
            flush()
        }
        s.close()
    }

    private fun line(i: InputStream): String {
        val b = StringBuilder()
        while (true) {
            val c = i.read()
            if (c < 0 || c == '\n'.code) return b.toString().trimEnd('\r')
            b.append(c.toChar())
        }
    }

    override fun close() {
        server.close()
        open.forEach { it.close() }
    }
}

fun json(status: Int, body: String) = FakeAiServer.Reply(status, body)
fun String.asJson() = JSONObject(this)
