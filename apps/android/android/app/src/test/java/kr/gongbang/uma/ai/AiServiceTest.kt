package kr.gongbang.uma.ai

import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 데스크톱 apps/desktop/src/main/ai/service.test.ts와 같은 경우를 본다 */
class AiServiceTest {
    private val server = FakeAiServer()
    private val key = "sk-test-0123456789"
    private val schema =
        """{"type":"object","properties":{"pick":{"type":"integer"}},"required":["pick"],"additionalProperties":false}"""

    @After
    fun close() = server.close()

    private fun service(keyFor: String? = "claude") =
        AiService({ if (it == keyFor) key else null }, server.http, 5000, 5000, retryDelayMs = 1)

    private fun question(p: String) = AiQuestion.of("$p-x", "규칙", "이번 턴", schema.asJson())!!

    private fun AiService.askLater(p: String) =
        CompletableFuture<AiResult<AiReply>>().also { f -> ask(p, question(p)) { f.complete(it) } }

    private fun <T> CompletableFuture<T>.wait(): T = get(10, TimeUnit.SECONDS)
    private fun AiService.ask(p: String) = askLater(p).wait()
    private fun AiService.models(p: String) =
        CompletableFuture<AiResult<List<AiModel>>>().also { f -> models(p) { f.complete(it) } }.wait()

    private fun failed(code: String, usage: AiUsage? = null) = AiResult.Failed(code, usage)
    private fun ok(text: String, usage: AiUsage) = AiResult.Ok(AiReply(text, usage))
    private fun same(expected: String, actual: String) =
        assertEquals(plain(expected.asJson()), plain(actual.asJson()))

    /** 필드 순서와 상관없이 견주려고 */
    private fun plain(v: Any?): Any? = when (v) {
        is JSONObject -> v.keys().asSequence().associateWith { plain(v.get(it)) }
        is JSONArray -> (0 until v.length()).map { plain(v.get(it)) }
        else -> v
    }

    private val claudeUsage = AiUsage(115, 100, 7)
    private val geminiUsage = AiUsage(50, 20, 7)
    private fun usageOf(p: String) = if (p == "claude") claudeUsage else geminiUsage

    private fun claudeAnswer(text: String, stop: String = "end_turn") = json(
        200,
        """{"content":[{"type":"thinking","thinking":"","signature":"s"},{"type":"text","text":${JSONObject.quote(text)}}],
        "stop_reason":"$stop","usage":{"input_tokens":10,"cache_read_input_tokens":100,"cache_creation_input_tokens":5,"output_tokens":7}}""",
    )

    private fun geminiAnswer(text: String, finish: String = "STOP") = json(
        200,
        """{"candidates":[{"content":{"parts":[{"text":"생각","thought":true},{"text":${JSONObject.quote(text)}}]},"finishReason":"$finish"}],
        "usageMetadata":{"promptTokenCount":50,"cachedContentTokenCount":20,"candidatesTokenCount":3,"thoughtsTokenCount":4}}""",
    )

    private fun answer(p: String, text: String) = if (p == "claude") claudeAnswer(text) else geminiAnswer(text)
    private fun claudeError(status: Int, type: String) =
        json(status, """{"type":"error","error":{"type":"$type","message":"비밀 $key 이번 턴"}}""")

    @Test
    fun noKeyNoRequest() {
        val ai = service(keyFor = null)
        for (p in AI_PROVIDERS.keys) {
            assertEquals(failed("no-key"), ai.models(p))
            assertEquals(failed("no-key"), ai.ask(p))
        }
        // 한 제공자의 키를 다른 제공자에게 쓰지 않는다
        assertEquals(failed("no-key"), service("claude").ask("gemini"))
        assertEquals(0, server.seen.size)
    }

    @Test
    fun claudeRequest() {
        server.replies = listOf(claudeAnswer("""{"pick":2}"""))
        assertEquals(ok("""{"pick":2}""", claudeUsage), service().ask("claude"))
        val s = server.seen.single()
        assertEquals("api.anthropic.com POST /v1/messages", "${s.host} ${s.method} ${s.path}")
        same(
            """{"model":"claude-x","max_tokens":8000,
            "system":[{"type":"text","text":"규칙","cache_control":{"type":"ephemeral"}}],
            "messages":[{"role":"user","content":"이번 턴"}],
            "output_config":{"effort":"low","format":{"type":"json_schema","schema":$schema}}}""",
            s.body,
        )
        assertEquals(key, s.headers["x-api-key"])
        assertEquals("2026-10-21", s.headers["anthropic-version"])
        onlyKnownHeaders(s)
    }

    @Test
    fun geminiRequest() {
        server.replies = listOf(geminiAnswer("""{"pick":1}"""))
        assertEquals(ok("""{"pick":1}""", geminiUsage), service("gemini").ask("gemini"))
        val s = server.seen.single()
        assertEquals(
            "generativelanguage.googleapis.com POST /v1beta/models/gemini-x:generateContent",
            "${s.host} ${s.method} ${s.path}",
        )
        same(
            """{"systemInstruction":{"parts":[{"text":"규칙"}]},"contents":[{"role":"user","parts":[{"text":"이번 턴"}]}],
            "generationConfig":{"responseMimeType":"application/json","responseJsonSchema":$schema,"maxOutputTokens":8000}}""",
            s.body,
        )
        assertEquals(key, s.headers["x-goog-api-key"])
        onlyKnownHeaders(s)
    }

    /** 앞의 둘 말고는 HTTP에 필요한 머리글뿐이고, 기기 정보가 없다 */
    private fun onlyKnownHeaders(s: FakeAiServer.Seen) {
        assertEquals("uma-gongbang", s.headers["user-agent"])
        val known = setOf(
            "x-api-key", "anthropic-version", "x-goog-api-key", "content-type", "content-length", "accept",
            "user-agent", "host", "connection", "accept-encoding", "cache-control", "pragma",
        )
        assertEquals(emptySet<String>(), s.headers.keys - known)
    }

    @Test
    fun onlyTheTwoAddresses() {
        for (u in listOf(
            "https://evil.example/", "http://api.anthropic.com/", "https://api.anthropic.com.evil.example/",
            "https://api.anthropic.com:8443/", "https://api.anthropic.com@evil.example/", "https://a@api.anthropic.com/",
        )) {
            assertFalse(u, AiHttp.allowed(URL(u)))
            val e = runCatching { server.http.send(u, emptyMap(), null, AiAbort()) }.exceptionOrNull()
            assertEquals("server", (e as AiFailure).code)
        }
        val extra = runCatching { server.http.send("$CLAUDE_ORIGIN/", mapOf("cookie" to "a"), null, AiAbort()) }
        assertTrue(extra.exceptionOrNull() is AiFailure)
        assertEquals(0, server.seen.size)
        assertTrue(AiHttp.allowed(URL("$CLAUDE_ORIGIN/v1/messages")))
    }

    @Test
    fun doesNotFollowRedirects() {
        for (p in AI_PROVIDERS.keys) {
            server.seen.clear()
            server.replies = listOf(FakeAiServer.Reply(307, "{}", "Location: /elsewhere\r\n"))
            assertEquals(failed("server"), service(p).ask(p))
            assertEquals(1, server.seen.size)
        }
    }

    @Test
    fun errorsBecomeNamesWithoutRetry() {
        val invalidKey = """{"error":{"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}"""
        for ((p, error, reply) in listOf(
            Triple("claude", "bad-key", claudeError(401, "authentication_error")),
            Triple("claude", "bad-key", claudeError(403, "permission_error")),
            Triple("claude", "quota", claudeError(402, "billing_error")),
            Triple("claude", "quota", claudeError(400, "billing_error")),
            Triple("claude", "quota", claudeError(429, "rate_limit_error")),
            Triple("claude", "server", claudeError(400, "invalid_request_error")),
            Triple("claude", "server", claudeError(404, "not_found_error")),
            Triple("gemini", "bad-key", json(400, invalidKey)),
            Triple("gemini", "bad-key", json(403, "{}")),
            Triple("gemini", "quota", json(429, "{}")),
            Triple("gemini", "server", json(400, """{"error":{}}""")),
            Triple("gemini", "server", json(200, "<html>")),
        )) {
            server.seen.clear()
            server.replies = listOf(reply)
            assertEquals(failed(error), service(p).ask(p))
            assertEquals("$p ${reply.status}", 1, server.seen.size)
            assertEquals(failed(error), service(p).models(p))
        }
    }

    @Test
    fun retriesOnceOnServerErrorOrLostConnection() {
        for (p in AI_PROVIDERS.keys) {
            val good = answer(p, "{}")
            for (first in listOf(json(529, "{}"), null)) {
                server.replies = listOf(first, good)
                assertEquals(ok("{}", usageOf(p)), service(p).ask(p))
            }
            for ((reply, error) in listOf(json(500, "{}") to "server", null to "offline")) {
                server.seen.clear()
                server.replies = listOf(reply)
                assertEquals(failed(error), service(p).ask(p))
                assertEquals("$p $error", 2, server.seen.size)
            }
        }
    }

    @Test
    fun answerCutHalfwayIsNotSentAgain() {
        // 답이 오기 시작했으면 요금이 나갔다
        server.replies = listOf(FakeAiServer.Reply(200, "{", cut = true))
        assertEquals(failed("server"), service().ask("claude"))
        assertEquals(1, server.seen.size)
    }

    @Test
    fun unusableAnswersKeepUsage() {
        for ((p, error, reply) in listOf(
            Triple("claude", "refused", claudeAnswer("""{"pick":1}""", "refusal")),
            Triple("claude", "bad-output", claudeAnswer("""{"pick":1}""", "max_tokens")),
            Triple("claude", "bad-output", claudeAnswer("""{"pick":1}""", "schema_enforcement_failed")),
            Triple("claude", "bad-output", claudeAnswer("")),
            Triple("gemini", "refused", geminiAnswer("", "SAFETY")),
            Triple("gemini", "bad-output", geminiAnswer("""{"pick":1}""", "MAX_TOKENS")),
        )) {
            server.seen.clear()
            server.replies = listOf(reply)
            assertEquals(failed(error, usageOf(p)), service(p).ask(p))
            assertEquals(1, server.seen.size)
        }
        server.replies = listOf(json(200, """{"promptFeedback":{"blockReason":"OTHER"}}"""))
        assertEquals(failed("refused", AiUsage(0, 0, 0)), service("gemini").ask("gemini"))
    }

    @Test
    fun timesOut() {
        for (p in AI_PROVIDERS.keys) FakeAiServer().use { own ->
            own.replies = listOf(FakeAiServer.Reply(200, "", hang = true))
            val ai = AiService({ key }, own.http, askTimeoutMs = 300, retryDelayMs = 1)
            assertEquals(failed("timeout"), ai.ask(p))
            Thread.sleep(300)
            // 느린 기기에서는 서버에 닿기 전에 끝날 수 있다. 다시 보내지만 않으면 된다
            assertTrue("${own.seen.size}", own.seen.size <= 1)
        }
    }

    @Test
    fun cancelWhileConnectingSendsNothing() {
        val abort = AiAbort()
        val sent = ByteArrayOutputStream()
        val http = AiHttp { url ->
            object : HttpURLConnection(url) {
                override fun connect() = abort.abort("cancelled")
                override fun getOutputStream() = sent.also { connect() }
                override fun getResponseCode() = 200
                override fun disconnect() = Unit
                override fun usingProxy() = false
            }
        }
        val e = runCatching { http.send("$CLAUDE_ORIGIN/v1/messages", emptyMap(), "{}", abort) }.exceptionOrNull()
        assertEquals("cancelled", (e as? AiFailure)?.code)
        assertEquals(0, sent.size())
    }

    @Test
    fun oneAtATimeAndCancel() {
        server.replies = listOf(FakeAiServer.Reply(200, "", hang = true), claudeAnswer("""{"pick":3}"""))
        val ai = service()
        val first = ai.askLater("claude")
        assertEquals(failed("busy"), ai.ask("claude"))
        for (i in 1..2000) if (server.seen.isEmpty()) Thread.sleep(5)
        assertEquals(1, server.seen.size)
        ai.cancel()
        assertEquals(failed("cancelled"), first.wait())
        assertEquals(ok("""{"pick":3}""", claudeUsage), ai.ask("claude"))
        ai.cancel() // 기다리는 것이 없으면 아무 일도 없다
        assertEquals(2, server.seen.size)
        ai.close()
        assertEquals(failed("cancelled"), ai.ask("claude"))
        assertEquals(2, server.seen.size)
    }

    @Test
    fun cancelledBeforeSendingSendsNothing() {
        val gate = CompletableFuture<Unit>()
        val ai = AiService({ gate.get(); key }, server.http, retryDelayMs = 1)
        val asked = ai.askLater("claude")
        ai.cancel()
        assertEquals(failed("cancelled"), asked.wait())
        gate.complete(Unit)
        Thread.sleep(100)
        assertEquals(0, server.seen.size)
    }

    @Test
    fun claudeModels() {
        fun model(id: String, structured: Boolean, low: Boolean, life: String = "active") =
            """{"id":"$id","display_name":"이름 $id","lifecycle":"$life","capabilities":
            {"structured_outputs":{"supported":$structured},"effort":{"supported":$low,"low":{"supported":$low}}}}"""
        server.replies = listOf(
            json(
                200,
                """{"data":[${model("a", true, true)},${model("b", true, false)},${model("c", false, true)},
                ${model("d", true, true, "retired")},{"id":"e","display_name":"e","capabilities":null}],"has_more":true,"last_id":"e&"}""",
            ),
            json(200, """{"data":[${model("f", true, true)}],"has_more":false,"last_id":"f"}"""),
        )
        assertEquals(AiResult.Ok(listOf(AiModel("a", "이름 a"), AiModel("f", "이름 f"))), service().models("claude"))
        assertEquals(listOf("/v1/models?limit=100", "/v1/models?limit=100&after_id=e%26"), server.seen.map { it.path })
        assertEquals("GET", server.seen[0].method)
    }

    @Test
    fun geminiModels() {
        fun model(name: String, method: String = "generateContent") =
            """{"name":"models/$name","displayName":"이름 $name","supportedGenerationMethods":["$method"]}"""
        server.replies = listOf(
            json(
                200,
                """{"models":[${model("gemini-a")},${model("gemini-a-image")},${model("gemini-b", "embedContent")}],"nextPageToken":"n&1"}""",
            ),
            json(200, """{"models":[${model("gemini-c")},${model("other")}]}"""),
        )
        assertEquals(
            AiResult.Ok(listOf(AiModel("gemini-a", "이름 gemini-a"), AiModel("gemini-c", "이름 gemini-c"))),
            service("gemini").models("gemini"),
        )
        assertEquals(
            listOf("/v1beta/models?pageSize=1000", "/v1beta/models?pageSize=1000&pageToken=n%261"),
            server.seen.map { it.path },
        )
    }

    @Test
    fun rejectsOddQuestions() {
        val s = schema.asJson()
        for (m in listOf("", "../x", "a/b", "a?b", "-a", "모델", "a".repeat(101), null)) {
            assertNull(m, AiQuestion.of(m, "", "", s))
        }
        assertNull(AiQuestion.of("m", "a".repeat(100_000), "", s))
        assertNull(AiQuestion.of("m", "", "", null))
    }
}
