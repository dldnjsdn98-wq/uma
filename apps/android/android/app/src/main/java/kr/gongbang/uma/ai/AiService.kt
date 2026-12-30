package kr.gongbang.uma.ai

import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

sealed interface AiResult<out T> {
    data class Ok<T>(val value: T) : AiResult<T>
    data class Failed(val error: String, val usage: AiUsage? = null) : AiResult<Nothing>
}

/**
 * 묻기: 키 확인, 한 번에 하나, 제한 시간, 최대 한 번 다시 보내기(데스크톱 service.ts와 같다). 실패는 이름으로만 돌려준다.
 * done은 정확히 한 번, 아무 스레드에서나 불린다.
 */
class AiService(
    private val keyOf: (String) -> String?,
    private val http: AiHttp,
    /** 다시 보내기까지 합친 제한 시간 */
    private val askTimeoutMs: Long = 60_000,
    private val modelsTimeoutMs: Long = 20_000,
    private val retryDelayMs: Long = 1000,
) {
    private val io = Executors.newCachedThreadPool { Thread(it, "uma-ai").apply { isDaemon = true } }
    private val timer = Executors.newSingleThreadScheduledExecutor {
        Thread(it, "uma-ai-timer").apply { isDaemon = true }
    }

    /** 기다리는 질문 */
    private val asking = AtomicReference<AiAbort?>(null)

    fun models(provider: String, done: (AiResult<List<AiModel>>) -> Unit) =
        run(provider, AiAbort(), modelsTimeoutMs, AI_PROVIDERS.getValue(provider)::models, done)

    fun ask(provider: String, q: AiQuestion, done: (AiResult<AiReply>) -> Unit) {
        val abort = AiAbort()
        if (!asking.compareAndSet(null, abort)) return done(AiResult.Failed("busy"))
        run(provider, abort, askTimeoutMs, { AI_PROVIDERS.getValue(provider).ask(q, it) }) {
            // 멈춘 질문이 늦게 정리되어도 뒤 질문의 자리는 그대로다
            asking.compareAndSet(abort, null)
            done(it)
        }
    }

    /** 기다리는 질문을 멈춘다. 자리는 바로 빈다 */
    fun cancel() {
        asking.getAndSet(null)?.abort("cancelled")
    }

    /** 화면이 없어질 때. 뒤로는 묻지 않는다 */
    fun close() {
        cancel()
        timer.shutdownNow()
        io.shutdown()
    }

    /** 제한 시간과 취소를 걸고 부른다. 멈추면 네트워크가 정리되기를 기다리지 않고 바로 답한다 */
    private fun <T> run(
        provider: String,
        abort: AiAbort,
        timeoutMs: Long,
        send: (AiCall) -> T,
        done: (AiResult<T>) -> Unit,
    ) {
        val settled = AtomicBoolean(false)
        val finish = { r: AiResult<T> -> if (settled.compareAndSet(false, true)) done(r) }
        try {
            val limit = timer.schedule({ abort.abort("timeout") }, timeoutMs, TimeUnit.MILLISECONDS)
            abort.onAbort { why ->
                finish(AiResult.Failed(why))
                // 연결 끊기는 소켓에 쓸 수 있어 메인 스레드에서 하지 않는다
                Thread({ abort.disconnect() }, "uma-ai-stop").apply { isDaemon = true }.start()
            }
            io.execute {
                val r = attempt(provider, abort, send)
                limit.cancel(false)
                finish(r)
            }
        } catch (e: RejectedExecutionException) {
            finish(AiResult.Failed("cancelled")) // 닫힌 뒤
        }
    }

    private fun <T> attempt(provider: String, abort: AiAbort, send: (AiCall) -> T): AiResult<T> = try {
        val key = keyOf(provider)
        if (key == null) AiResult.Failed("no-key") else AiResult.Ok(sendWithRetry(AiCall(http, key, abort), abort, send))
    } catch (e: AiFailure) {
        AiResult.Failed(e.code, e.usage)
    } catch (e: Exception) {
        // 예외의 글에는 주소나 보낸 내용이 들어 있을 수 있어 남기지 않는다
        AiResult.Failed("server")
    }

    /** 일시적인 실패면 한 번만 더 보낸다 */
    private fun <T> sendWithRetry(call: AiCall, abort: AiAbort, send: (AiCall) -> T): T {
        try {
            return send(call)
        } catch (e: AiFailure) {
            if (!e.retryable || abort.aborted != null) throw e
        }
        abort.pause(retryDelayMs)
        return send(call)
    }
}
