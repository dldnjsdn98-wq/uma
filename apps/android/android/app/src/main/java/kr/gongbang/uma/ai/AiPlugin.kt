package kr.gongbang.uma.ai

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

/**
 * AI에게 물어보기(TRN-17, T23). 요청과 키는 여기(네이티브)서만 다루고, 키를 돌려주는 메서드는 없다.
 * 로그를 남기지 않는다. Capacitor가 호출 내용을 logcat에 쓰는 것은 capacitor.config.json의 loggingBehavior로 껐다.
 */
@CapacitorPlugin(name = "UmaAi")
class AiPlugin : Plugin() {
    private lateinit var keys: AiKeyStore
    private lateinit var ai: AiService

    override fun load() {
        keys = AiKeyStore(File(context.noBackupFilesDir, "ai-keys.json"), KeystoreCipher())
        ai = AiService(keys::get, AiHttp())
    }

    override fun handleOnDestroy() {
        ai.close()
    }

    /** 플러그인 메서드는 Capacitor의 작업 스레드에서 불리므로 Keystore와 파일을 바로 써도 된다 */
    private inline fun withProvider(call: PluginCall, block: (String) -> Unit) {
        val p = call.getString("provider")
        if (p == null || p !in AI_PROVIDERS) call.reject("bad ai provider") else block(p)
    }

    @PluginMethod
    fun hasKey(call: PluginCall) = withProvider(call) { p ->
        call.resolve(JSObject().put("has", keys.get(p) != null))
    }

    @PluginMethod
    fun setKey(call: PluginCall) = withProvider(call) { p ->
        val error = keys.set(p, call.getString("key") ?: "")
        call.resolve(JSObject().put("ok", error == null).apply { if (error != null) put("error", error) })
    }

    @PluginMethod
    fun clearKey(call: PluginCall) = withProvider(call) { p ->
        try {
            keys.clear(p)
            call.resolve()
        } catch (e: Exception) {
            call.reject("ai key not cleared")
        }
    }

    @PluginMethod
    fun models(call: PluginCall) = withProvider(call) { p ->
        ai.models(p) { r ->
            call.resolve(
                result(r) { models ->
                    put("models", JSArray().apply { for (m in models) put(JSObject().put("id", m.id).put("name", m.name)) })
                },
            )
        }
    }

    @PluginMethod
    fun ask(call: PluginCall) = withProvider(call) { p ->
        val q = AiQuestion.of(
            call.getString("model"),
            call.getString("system"),
            call.getString("input"),
            call.getObject("schema"),
        )
        if (q == null) {
            call.reject("bad ai request")
        } else {
            ai.ask(p, q) { r ->
                call.resolve(result(r) { a -> put("text", a.text).put("usage", usage(a.usage)) })
            }
        }
    }

    @PluginMethod
    fun cancel(call: PluginCall) {
        ai.cancel()
        call.resolve()
    }

    private fun <T> result(r: AiResult<T>, ok: JSObject.(T) -> Unit): JSObject = when (r) {
        is AiResult.Ok -> JSObject().put("ok", true).apply { ok(r.value) }
        is AiResult.Failed -> JSObject().put("ok", false).put("error", r.error)
            .apply { r.usage?.let { put("usage", usage(it)) } }
    }

    private fun usage(u: AiUsage) =
        JSObject().put("input", u.input).put("cached", u.cached).put("output", u.output)
}
