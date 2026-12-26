package kr.gongbang.uma.ai

import java.net.URLEncoder
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * 두 제공자의 요청과 답. 데스크톱(apps/desktop/src/main/ai/claude.ts, gemini.ts)과 같은 본문을 보내고 같은 뜻으로 읽는다.
 */
data class AiQuestion(val model: String, val system: String, val input: String, val schema: JSONObject) {
    companion object {
        private val MODEL = Regex("[A-Za-z0-9][A-Za-z0-9._-]{0,99}")

        /** 한 턴의 상황에는 넉넉하고, 실수로 큰 자료를 보내는 것은 막는다 */
        private const val MAX_CHARS = 100_000

        /** 화면에서 온 값을 확인한다. 모델 이름은 주소에 들어가므로 정해진 글자만 받는다 */
        fun of(model: String?, system: String?, input: String?, schema: JSONObject?): AiQuestion? {
            if (model == null || system == null || input == null || schema == null) return null
            if (!MODEL.matches(model)) return null
            if (system.length + input.length + schema.toString().length > MAX_CHARS) return null
            return AiQuestion(model, system, input, schema)
        }
    }
}

data class AiModel(val id: String, val name: String)

/** 답은 글 그대로다. JSON인지는 화면 쪽(android.ts)이 확인한다: 안드로이드의 org.json은 JSON이 아닌 글도 받아들인다 */
data class AiReply(val text: String, val usage: AiUsage)

/** 키 하나로 보내는 자리 */
class AiCall(private val http: AiHttp, val key: String, private val abort: AiAbort) {
    fun send(url: String, headers: Map<String, String>, body: JSONObject? = null): AiResponse =
        http.send(url, headers + ("content-type" to "application/json"), body?.toString(), abort)
}

interface AiProviderApi {
    fun models(call: AiCall): List<AiModel>
    fun ask(q: AiQuestion, call: AiCall): AiReply
}

/** 답 길이의 상한(생각한 양 포함) */
private const val MAX_OUTPUT_TOKENS = 8000

/** 끝나지 않는 목록은 끊는다 */
private const val MAX_PAGES = 5

// optString은 안드로이드에서 JSON의 null을 "null"이라는 글자로 돌려주므로 쓰지 않는다
private fun JSONObject.str(name: String): String? = opt(name) as? String
private fun JSONObject.num(name: String): Long = (opt(name) as? Number)?.toLong() ?: 0
private fun JSONArray?.objects(): List<JSONObject> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

private fun obj(vararg pairs: Pair<String, Any>): JSONObject =
    JSONObject().apply { for ((k, v) in pairs) put(k, v) }
private fun arr(vararg items: Any): JSONArray = JSONArray().apply { for (i in items) put(i) }

private fun parse(body: String?): JSONObject? = try {
    body?.let { JSONObject(it) }
} catch (e: JSONException) {
    null
}

private fun okBody(r: AiResponse, failure: (JSONObject?) -> AiFailure?): JSONObject {
    if (r.status !in 200..299) throw failure(parse(r.body)) ?: failureOfStatus(r.status)
    return parse(r.body) ?: throw AiFailure("server")
}

private fun reply(text: String?, usage: AiUsage): AiReply =
    if (text.isNullOrBlank()) throw AiFailure("bad-output", usage = usage) else AiReply(text, usage)

private fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")

object Claude : AiProviderApi {
    /** 데스크톱의 공식 SDK(1.25.0)가 보내는 값 */
    private const val VERSION = "2026-10-21"

    private fun request(call: AiCall, path: String, body: JSONObject? = null): JSONObject {
        val r = call.send(
            "$CLAUDE_ORIGIN/v1/$path",
            mapOf("x-api-key" to call.key, "anthropic-version" to VERSION),
            body,
        )
        return okBody(r) { e ->
            if (e?.optJSONObject("error")?.str("type") == "billing_error") AiFailure("quota") else null
        }
    }

    /** JSON 스키마와 낮은 effort를 함께 쓸 수 있는 모델만 */
    override fun models(call: AiCall): List<AiModel> {
        val out = mutableListOf<AiModel>()
        var after: String? = null
        for (page in 0 until MAX_PAGES) {
            val r = request(call, "models?limit=100" + (after?.let { "&after_id=${enc(it)}" } ?: ""))
            for (m in r.optJSONArray("data").objects()) {
                val id = m.str("id") ?: continue
                val can = m.optJSONObject("capabilities")
                if (m.str("lifecycle") == "retired") continue
                if (supported(can?.optJSONObject("structured_outputs")) &&
                    supported(can?.optJSONObject("effort")?.optJSONObject("low"))
                ) {
                    out += AiModel(id, m.str("display_name") ?: id)
                }
            }
            after = r.str("last_id")
            if (r.opt("has_more") != true || after == null) break
        }
        return out
    }

    private fun supported(o: JSONObject?): Boolean = o?.opt("supported") == true

    override fun ask(q: AiQuestion, call: AiCall): AiReply {
        val r = request(
            call,
            "messages",
            obj(
                "model" to q.model,
                "max_tokens" to MAX_OUTPUT_TOKENS,
                // 앞부분은 턴마다 같으므로 캐시한다
                "system" to arr(
                    obj("type" to "text", "text" to q.system, "cache_control" to obj("type" to "ephemeral")),
                ),
                "messages" to arr(obj("role" to "user", "content" to q.input)),
                "output_config" to obj(
                    "effort" to "low",
                    "format" to obj("type" to "json_schema", "schema" to q.schema),
                ),
            ),
        )
        val u = r.optJSONObject("usage") ?: JSONObject()
        val cached = u.num("cache_read_input_tokens")
        val usage = AiUsage(
            input = u.num("input_tokens") + cached + u.num("cache_creation_input_tokens"),
            cached = cached,
            output = u.num("output_tokens"),
        )
        when (r.str("stop_reason")) {
            "end_turn" -> Unit
            "refusal" -> throw AiFailure("refused", usage = usage)
            // max_tokens, schema_enforcement_failed 등: 끝까지 맞게 온 답만 쓴다
            else -> throw AiFailure("bad-output", usage = usage)
        }
        return reply(r.optJSONArray("content").objects().lastOrNull { it.str("type") == "text" }?.str("text"), usage)
    }
}

object Gemini : AiProviderApi {
    /** 답하지 않기로 한 이유. 나머지(MAX_TOKENS 등)는 bad-output */
    private val REFUSED =
        setOf("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "MODEL_ARMOR")

    /** 글로 답하지 않는 모델(그림·음성 등). 목록에 출력 형식이 없어 이름으로 거른다 */
    private val NOT_TEXT = Regex("image|tts|audio|live|embedding|robotics|computer-use")

    /** 키는 주소가 아니라 머리글로만 보낸다 */
    private fun request(call: AiCall, path: String, body: JSONObject? = null): JSONObject {
        val r = call.send("$GEMINI_ORIGIN/v1beta/$path", mapOf("x-goog-api-key" to call.key), body)
        return okBody(r) { e ->
            // 틀린 키는 401이 아니라 400과 이유 API_KEY_INVALID로 온다
            val invalid = r.status == 400 &&
                e?.optJSONObject("error")?.optJSONArray("details").objects()
                    .any { it.str("reason") == "API_KEY_INVALID" }
            if (invalid) AiFailure("bad-key") else null
        }
    }

    override fun models(call: AiCall): List<AiModel> {
        val out = mutableListOf<AiModel>()
        var token = ""
        for (page in 0 until MAX_PAGES) {
            val r = request(call, "models?pageSize=1000" + if (token.isEmpty()) "" else "&pageToken=${enc(token)}")
            for (m in r.optJSONArray("models").objects()) {
                val id = m.str("name")?.removePrefix("models/") ?: continue
                if (!id.startsWith("gemini-") || NOT_TEXT.containsMatchIn(id)) continue
                val methods = m.optJSONArray("supportedGenerationMethods") ?: continue
                if ((0 until methods.length()).any { methods.opt(it) == "generateContent" }) {
                    out += AiModel(id, m.str("displayName") ?: id)
                }
            }
            token = r.str("nextPageToken") ?: ""
            if (token.isEmpty()) break
        }
        return out
    }

    override fun ask(q: AiQuestion, call: AiCall): AiReply {
        val r = request(
            call,
            "models/${q.model}:generateContent",
            obj(
                "systemInstruction" to obj("parts" to arr(obj("text" to q.system))),
                "contents" to arr(obj("role" to "user", "parts" to arr(obj("text" to q.input)))),
                "generationConfig" to obj(
                    "responseMimeType" to "application/json",
                    "responseJsonSchema" to q.schema,
                    "maxOutputTokens" to MAX_OUTPUT_TOKENS,
                ),
            ),
        )
        val u = r.optJSONObject("usageMetadata") ?: JSONObject()
        val usage = AiUsage(
            input = u.num("promptTokenCount"),
            cached = u.num("cachedContentTokenCount"),
            output = u.num("candidatesTokenCount") + u.num("thoughtsTokenCount"),
        )
        val answer = r.optJSONArray("candidates").objects().firstOrNull()
        val finish = answer?.str("finishReason")
        if (!r.optJSONObject("promptFeedback")?.str("blockReason").isNullOrEmpty() || finish in REFUSED) {
            throw AiFailure("refused", usage = usage)
        }
        if (finish != "STOP") throw AiFailure("bad-output", usage = usage)
        val text = answer?.optJSONObject("content")?.optJSONArray("parts").objects()
            .filter { it.opt("thought") != true }
            .joinToString("") { it.str("text") ?: "" }
        return reply(text, usage)
    }
}

/** ai.ts의 AI_PROVIDERS와 같은 이름 */
val AI_PROVIDERS: Map<String, AiProviderApi> = mapOf("claude" to Claude, "gemini" to Gemini)
