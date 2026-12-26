/**
 * AI에게 물어보기(TRN-17, T23). 사용자가 자기 API 키를 넣었을 때만 쓰는 선택 기능의 플랫폼 계약.
 * 요청은 앱 화면이 아니라 기기 쪽(데스크톱 main, 안드로이드 네이티브)에서만, 정해진 두 주소로만 보낸다.
 * 키와 보낸 내용은 로그·백업·오류에 남기지 않는다. 실패는 던지지 않고 짧은 이름으로만 돌려준다.
 */
export const AI_PROVIDERS = ['claude', 'gemini'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

/**
 * - `no-key` 키가 없거나 읽지 못함(다시 넣어야 한다)
 * - `bad-key` 키가 틀렸거나 권한이 없음
 * - `quota` 한도·요금 문제
 * - `offline` 서버에 닿지 못함
 * - `timeout` 제한 시간을 넘김
 * - `refused` AI가 답하지 않기로 함
 * - `bad-output` 답이 형식에 맞지 않거나 도중에 끊김
 * - `server` 그 밖의 서버 오류
 * - `busy` 앞의 질문이 아직 끝나지 않음(한 번에 하나만 보낸다)
 * - `cancelled` cancel()로 멈춤
 */
export type AiError =
  | 'no-key'
  | 'bad-key'
  | 'quota'
  | 'offline'
  | 'timeout'
  | 'refused'
  | 'bad-output'
  | 'server'
  | 'busy'
  | 'cancelled';

export interface AiModel {
  id: string;
  /** 화면에 보일 이름 */
  name: string;
}

/** 쓴 토큰 수. input은 cached를 포함한 전체, output은 생각한 양을 포함한다 */
export interface AiUsage {
  input: number;
  /** input 가운데 캐시에서 읽은 것(값이 싸다) */
  cached: number;
  output: number;
}

export interface AiAskRequest {
  provider: AiProvider;
  /** models()가 준 id */
  model: string;
  /** 바뀌지 않는 앞부분(규칙·공략 지식). 같으면 값이 싸진다 */
  system: string;
  /** 이번에 바뀐 값 */
  input: string;
  /** 답의 JSON 스키마(객체는 additionalProperties: false와 required를 적는다). 길이 제한은 지켜 주지 않는다 */
  schema: Record<string, unknown>;
}

export type AiAnswer =
  | { ok: true; json: unknown; usage: AiUsage }
  /** 실패해도 요금이 나간 답(refused, bad-output)이면 usage가 있다 */
  | { ok: false; error: AiError; usage?: AiUsage };

export type AiModels = { ok: true; models: AiModel[] } | { ok: false; error: AiError };

/**
 * - `no-secure-storage` 기기의 암호화된 저장소를 쓸 수 없어 저장하지 않음
 * - `bad-format` 키로 쓸 수 없는 글자(빈 값, 공백, 한글 등)
 */
export type AiKeyResult = { ok: true } | { ok: false; error: 'no-secure-storage' | 'bad-format' };

/** 키가 없는 동안에는 어떤 함수도 인터넷에 요청하지 않는다. 저장한 키를 돌려주는 함수는 없다. */
export interface PlatformAi {
  /** 쓸 수 있는 제공자 */
  readonly providers: readonly AiProvider[];
  hasKey(p: AiProvider): Promise<boolean>;
  /** 암호화해 저장한다(앞의 키를 바꾼다). 맞는 키인지는 models()로 확인한다 */
  setKey(p: AiProvider, key: string): Promise<AiKeyResult>;
  clearKey(p: AiProvider): Promise<void>;
  /** 그 키로 쓸 수 있고 이 기능에 맞는 모델 */
  models(p: AiProvider): Promise<AiModels>;
  /** 한 번에 하나만. 앞의 질문이 끝나지 않았으면 `busy` */
  ask(req: AiAskRequest): Promise<AiAnswer>;
  /** 기다리는 질문을 멈춘다(`cancelled`). 이미 보낸 요청의 요금은 나갈 수 있다 */
  cancel(): Promise<void>;
}
