import type { AiModel, AiUsage } from '@uma/platform';
import {
  AiFailure,
  failureOfStatus,
  GEMINI_ORIGIN,
  MAX_OUTPUT_TOKENS,
  parseAnswer,
  type AiCall,
  type AiQuestion,
} from './http.ts';

/**
 * Gemini(REST v1beta). 필드 이름은 Google 공식 SDK(@google/genai 3.12.0)가 보내고 읽는 것에서 확인했다.
 * 키는 주소가 아니라 머리글로만 보낸다.
 */
interface GeminiModel {
  /** `models/…` */
  name?: string;
  displayName?: string;
  supportedGenerationMethods?: string[];
}

interface GeminiAnswer {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    cachedContentTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
}

/** 답하지 않기로 한 이유. 나머지(MAX_TOKENS 등)는 bad-output */
const REFUSED: ReadonlySet<string> = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'MODEL_ARMOR',
]);

/** 글로 답하지 않는 모델(그림·음성 등). 목록에 출력 형식이 없어 이름으로 거른다 */
const NOT_TEXT = /image|tts|audio|live|embedding|robotics|computer-use/;

async function failureOf(res: Response): Promise<AiFailure> {
  // 틀린 키는 401이 아니라 400과 이유 API_KEY_INVALID로 온다
  if (res.status === 400) {
    const body = (await res.json().catch(() => null)) as {
      error?: { details?: { reason?: string }[] };
    } | null;
    if (body?.error?.details?.some?.((d) => d.reason === 'API_KEY_INVALID'))
      return new AiFailure('bad-key');
  }
  return failureOfStatus(res.status);
}

async function request<T>(path: string, call: AiCall, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await call.fetch(`${GEMINI_ORIGIN}/v1beta/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': call.key },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: call.signal,
    });
  } catch {
    throw new AiFailure('offline', true);
  }
  if (!res.ok) throw await failureOf(res);
  try {
    return (await res.json()) as T;
  } catch {
    throw new AiFailure('server');
  }
}

export async function geminiModels(call: AiCall): Promise<AiModel[]> {
  const out: AiModel[] = [];
  let token = '';
  // 한 번에 1000개까지 오므로 보통 한 쪽이다. 끝나지 않는 목록은 끊는다
  for (let page = 0; page < 5; page++) {
    const r = await request<{ models?: GeminiModel[]; nextPageToken?: string }>(
      `models?pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`,
      call,
    );
    for (const m of r.models ?? []) {
      const id = m.name?.replace(/^models\//, '') ?? '';
      if (!id.startsWith('gemini-') || NOT_TEXT.test(id)) continue;
      if (m.supportedGenerationMethods?.includes('generateContent'))
        out.push({ id, name: m.displayName ?? id });
    }
    token = r.nextPageToken ?? '';
    if (!token) break;
  }
  return out;
}

export async function askGemini(q: AiQuestion, call: AiCall) {
  const r = await request<GeminiAnswer>(`models/${q.model}:generateContent`, call, {
    systemInstruction: { parts: [{ text: q.system }] },
    contents: [{ role: 'user', parts: [{ text: q.input }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: q.schema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
  });
  const u = r.usageMetadata;
  const usage: AiUsage = {
    input: u?.promptTokenCount ?? 0,
    cached: u?.cachedContentTokenCount ?? 0,
    output: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
  };
  const answer = r.candidates?.[0];
  if (r.promptFeedback?.blockReason || REFUSED.has(answer?.finishReason ?? ''))
    throw new AiFailure('refused', false, usage);
  if (answer?.finishReason !== 'STOP') throw new AiFailure('bad-output', false, usage);
  const text = answer.content?.parts
    ?.filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('');
  return parseAnswer(text, usage);
}
