import type { AiError, AiUsage } from '@uma/platform';

/**
 * AI 요청이 나가는 문. 모든 요청은 createAiFetch로 만든 함수만 쓴다: 정해진 두 주소로만,
 * 정해진 머리글만 달고, 다른 곳으로 넘기는 응답은 따라가지 않는다.
 */
export const CLAUDE_ORIGIN = 'https://api.anthropic.com';
export const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com';
const ORIGINS: ReadonlySet<string> = new Set([CLAUDE_ORIGIN, GEMINI_ORIGIN]);

/** SDK는 운영체제·실행 환경 같은 기기 정보와 환경 변수의 머리글도 붙인다. 여기 있는 것만 내보낸다. */
const HEADERS: ReadonlySet<string> = new Set([
  'accept',
  'anthropic-version',
  'authorization',
  'content-type',
  'x-api-key',
  'x-goog-api-key',
]);

export function createAiFetch(fetchImpl: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!ORIGINS.has(url.origin)) throw new Error('허용되지 않은 주소');
    const headers = new Headers();
    new Headers(init?.headers).forEach((value, name) => {
      if (HEADERS.has(name)) headers.set(name, value);
    });
    headers.set('user-agent', 'uma-gongbang');
    return fetchImpl(url.toString(), {
      method: init?.method ?? 'GET',
      headers,
      body: init?.body ?? null,
      signal: init?.signal ?? null,
      redirect: 'manual',
      credentials: 'omit',
    });
  };
}

/** 이름만 있는 실패. 서버가 준 문구나 보낸 내용은 담지 않는다. */
export class AiFailure extends Error {
  constructor(
    readonly code: AiError,
    /** 한 번 더 보내 볼 만한지(연결 끊김, 서버 쪽 일시 오류) */
    readonly retryable = false,
    readonly usage?: AiUsage,
  ) {
    super(`ai: ${code}`);
  }
}

/** HTTP 상태 → 실패 이름 */
export function failureOfStatus(status: number): AiFailure {
  if (status === 401 || status === 403) return new AiFailure('bad-key');
  if (status === 402 || status === 429) return new AiFailure('quota');
  return new AiFailure('server', status >= 500);
}

export function parseAnswer(text: string | undefined, usage: AiUsage) {
  try {
    return { json: JSON.parse(text ?? '') as unknown, usage };
  } catch {
    throw new AiFailure('bad-output', false, usage);
  }
}

export interface AiCall {
  key: string;
  fetch: typeof fetch;
  signal: AbortSignal;
}

export interface AiQuestion {
  model: string;
  system: string;
  input: string;
  schema: Record<string, unknown>;
}

/** 답의 최대 토큰. 답은 짧지만 생각하는 양도 여기에 들어간다 */
export const MAX_OUTPUT_TOKENS = 8000;
