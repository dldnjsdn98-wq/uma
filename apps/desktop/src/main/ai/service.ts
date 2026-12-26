import type {
  AiAnswer,
  AiAskRequest,
  AiError,
  AiModel,
  AiModels,
  AiProvider,
  AiUsage,
} from '@uma/platform';
import { askGemini, geminiModels } from './gemini.ts';
import { AiFailure, createAiFetch, type AiCall, type AiQuestion } from './http.ts';
import type { AiKeyStore } from './keys.ts';

/** 묻기: 키 확인, 한 번에 하나, 제한 시간, 최대 한 번 다시 보내기. 실패는 이름으로만 돌려준다. */

interface Provider {
  models(call: AiCall): Promise<AiModel[]>;
  ask(q: AiQuestion, call: AiCall): Promise<{ json: unknown; usage: AiUsage }>;
}

const PROVIDERS: Record<AiProvider, Provider> = {
  // SDK가 커서(1MB 남짓) 물어볼 때만 불러온다. 키가 없는 사용자의 시작 시간에는 영향이 없다
  claude: {
    models: async (call) => (await import('./claude.ts')).claudeModels(call),
    ask: async (q, call) => (await import('./claude.ts')).askClaude(q, call),
  },
  gemini: { models: geminiModels, ask: askGemini },
};

export interface AiServiceOptions {
  keys: AiKeyStore;
  fetch: typeof fetch;
  /** 다시 보내기까지 합친 제한 시간(ms) */
  askTimeoutMs?: number;
  modelsTimeoutMs?: number;
  retryDelayMs?: number;
}

export function createAiService(opts: AiServiceOptions) {
  const { keys, askTimeoutMs = 60_000, modelsTimeoutMs = 20_000, retryDelayMs = 1000 } = opts;
  const fetch = createAiFetch(opts.fetch);
  /** 기다리는 질문 */
  let asking: AbortController | null = null;

  /** 제한 시간과 취소를 걸고 부른다. 일시적인 실패면 한 번만 더 보낸다. */
  async function run<T>(
    p: AiProvider,
    abort: AbortController,
    timeoutMs: number,
    send: (call: AiCall) => Promise<T>,
  ): Promise<{ ok: true; value: T } | { ok: false; error: AiError; usage?: AiUsage }> {
    const timer = setTimeout(() => abort.abort('timeout' satisfies AiError), timeoutMs);
    const { signal } = abort;
    try {
      const key = await keys.get(p);
      if (!key) return { ok: false, error: 'no-key' };
      for (let attempt = 0; ; attempt++) {
        signal.throwIfAborted();
        try {
          return { ok: true, value: await send({ key, fetch, signal }) };
        } catch (e) {
          if (signal.aborted || attempt > 0 || !(e instanceof AiFailure && e.retryable)) throw e;
        }
        await new Promise((r) => setTimeout(r, retryDelayMs));
      }
    } catch (e) {
      if (signal.aborted) return { ok: false, error: signal.reason as AiError };
      if (!(e instanceof AiFailure)) return { ok: false, error: 'server' };
      return { ok: false, error: e.code, ...(e.usage ? { usage: e.usage } : {}) };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async models(p: AiProvider): Promise<AiModels> {
      const r = await run(p, new AbortController(), modelsTimeoutMs, PROVIDERS[p].models);
      return r.ok ? { ok: true, models: r.value } : { ok: false, error: r.error };
    },
    async ask({ provider, ...q }: AiAskRequest): Promise<AiAnswer> {
      if (asking) return { ok: false, error: 'busy' };
      const abort = (asking = new AbortController());
      try {
        const r = await run(provider, abort, askTimeoutMs, (call) =>
          PROVIDERS[provider].ask(q, call),
        );
        return r.ok ? { ok: true, ...r.value } : r;
      } finally {
        if (asking === abort) asking = null;
      }
    },
    cancel(): void {
      asking?.abort('cancelled' satisfies AiError);
      asking = null;
    },
  };
}
