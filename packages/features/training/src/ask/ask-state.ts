/**
 * AI에게 물어보기(TRN-17)의 상태와 요청. 앱 창의 이 파일만 요청을 보낸다: 오버레이와 버블은 상태를 받아 그리고 누른 것만 알린다.
 * 질문은 `askAi()`(단추를 누름)에서만 나간다. 키는 저장할 때 `Platform.ai`로 넘기고 어디에도 남기지 않는다.
 * 키가 있으면 동의한 것이다: 동의해야 키를 넣을 수 있고, 키를 지우면 동의도 사라진다
 */
import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { resolveScenario } from '@uma/domain/training';
import { askRequest, readAnswer, type AiAnswer, type AskRequest } from '@uma/domain/training-ai';
import type { AiError, AiKeyResult, AiModels, AiProvider, AiUsage } from '@uma/platform';
import { getPlatform, persisted } from '@uma/runtime';
import { adviceInput, adviceNow, adviceOff, adviceOn, planNow } from '../advice/advice-state.ts';
import { names, scenarios } from '../data.ts';
import { activeId, settings, state } from '../state.ts';
import { askUsageStore } from '../store.ts';
import { answerView, type AskView } from './view.ts';

const usage = persisted(askUsageStore);
/** 횟수를 남길 육성 수 */
const MAX_RUNS = 20;

/** 고른 제공자. 고르지 않았거나 이 기기에 없는 제공자면 null */
export const aiProvider = computed<AiProvider | null>(() => {
  const chosen = settings.value.value.ai?.provider;
  return (wired.value && getPlatform().ai?.providers.find((p) => p === chosen)) || null;
});
export const aiModel = computed<string | null>(() =>
  aiProvider.value ? (settings.value.value.ai?.models[aiProvider.value] ?? null) : null,
);

const setAi = (
  change: (ai: { provider: string; models: Record<string, string> }) => {
    provider: string;
    models: Record<string, string>;
  },
): Promise<void> =>
  settings
    .update((s) => ({ ...s, ai: change(s.ai ?? { provider: '', models: {} }) }))
    .catch(() => undefined);
export const setAiProvider = (provider: AiProvider): Promise<void> =>
  setAi((ai) => ({ ...ai, provider }));
export const setAiModel = (provider: AiProvider, model: string): Promise<void> =>
  setAi((ai) => ({ ...ai, models: { ...ai.models, [provider]: model } }));

// ── 키와 모델 목록 ───────────────────────────────────────────────────────────

/** 키가 있는지. 아직 모르면 없음 */
export const aiKeys = signal<Partial<Record<AiProvider, boolean>>>({});
/** 받아 온 모델 목록. 앱을 다시 켜거나 키가 바뀌면 다시 받는다 */
export const aiModels = signal<Partial<Record<AiProvider, AiModels | 'loading'>>>({});
const loading: Partial<Record<AiProvider, Promise<AiModels>>> = {};

/** 기기에 물을 뿐 인터넷에 요청하지 않는다 */
export async function refreshAiKey(p: AiProvider): Promise<void> {
  const has = await getPlatform()
    .ai?.hasKey(p)
    .catch(() => false);
  aiKeys.value = { ...aiKeys.peek(), [p]: !!has };
}

/** 모델 목록을 받는다(설정을 열거나 물을 때만). 받는 중이면 그것을 기다린다 */
export function loadAiModels(p: AiProvider): Promise<AiModels> {
  const before = loading[p];
  if (before) return before;
  aiModels.value = { ...aiModels.peek(), [p]: 'loading' };
  const mine = getPlatform()
    .ai!.models(p)
    .catch((): AiModels => ({ ok: false, error: 'server' }))
    .then((r) => {
      // 그사이 키가 바뀌었으면 옛 키의 목록이다
      if (loading[p] === mine) {
        delete loading[p];
        batch(() => {
          aiModels.value = { ...aiModels.peek(), [p]: r };
          // 키가 통한다: 키 때문에 막혔던 질문을 다시 할 수 있다
          const error = result.peek()?.error;
          if (r.ok && (error === 'bad-key' || error === 'no-key')) result.value = null;
        });
      }
      return r;
    });
  loading[p] = mine;
  return mine;
}

/** 키가 바뀌었다: 그 키로 받은 것과 기다리던 질문을 버린다 */
function forgetKey(p: AiProvider): void {
  delete loading[p];
  const { [p]: _, ...rest } = aiModels.peek();
  batch(() => {
    aiModels.value = rest;
    if (result.peek() && !result.peek()!.answer) result.value = null;
  });
  stopAsking();
}

export async function saveAiKey(
  p: AiProvider,
  key: string,
): Promise<AiKeyResult | { ok: false; error: 'failed' }> {
  const r = await getPlatform()
    .ai!.setKey(p, key)
    .catch(() => ({ ok: false, error: 'failed' }) as const);
  if (r.ok) forgetKey(p);
  await refreshAiKey(p);
  return r;
}

/** 지우지 못했으면 false */
export async function clearAiKey(p: AiProvider): Promise<boolean> {
  stopAsking();
  await getPlatform()
    .ai!.clearKey(p)
    .catch(() => undefined);
  await refreshAiKey(p);
  if (aiKeys.peek()[p]) return false;
  forgetKey(p);
  return true;
}

/** 고른 모델이 목록에서 사라졌는지. 목록을 받기 전에는 모른다 */
export const aiModelGone = computed(() => {
  const list = aiProvider.value && aiModels.value[aiProvider.value];
  return (
    !!aiModel.value &&
    !!list &&
    list !== 'loading' &&
    list.ok &&
    !list.models.some((x) => x.id === aiModel.value)
  );
});

// ── 질문 ─────────────────────────────────────────────────────────────────────

interface Question {
  /** 같은 상황인지. 읽은 숫자가 다듬어진 것만으로는 바뀌지 않는다 */
  key: string;
  session: string;
  provider: AiProvider;
  model: string | null;
  request: AskRequest;
}

/** 지금 물을 수 있는 것. 키가 없거나 고를 수 있는 턴이 아니면 null */
const question = computed<Question | null>(() => {
  const provider = aiProvider.value;
  const session = activeId.value;
  const advice = adviceInput.value;
  const plan = planNow.value;
  if (!provider || !aiKeys.value[provider] || !session || !advice?.turn || !plan) return null;
  const told = (role: 'pick' | 'alt') =>
    adviceNow.value.find((a) => a.role === role)?.reason ?? null;
  const request = askRequest({
    advice,
    off: adviceOff.value,
    plan,
    told: { pick: told('pick'), alt: told('alt') },
    names: {
      scenario: resolveScenario(advice.scenarioId, scenarios.value)?.nameKo ?? null,
      card: names.card,
      support: names.supportName,
    },
  });
  if (!request) return null;
  const model = aiModel.value;
  const key = JSON.stringify([
    session,
    provider,
    model,
    advice.turn.turn,
    // 섬 특훈은 단추를 늦게 읽어 뒤늦게 생길 수 있다: 그것으로는 기다리던 답을 버리지 않는다
    request.actions
      .filter((a) => a.kind !== 'special')
      .map((a) => (a.kind === 'race' ? [a.entry, a.race?.id ?? null] : a)),
    // 시나리오와 목적
    request.system,
    advice.trainee,
    advice.targetStats,
  ]);
  return { key, session, provider, model, request };
});

/** 기다리는 질문 */
const waiting = signal<Pick<Question, 'key' | 'session'> | null>(null);
/** 마지막 질문의 결과. 같은 상황이면 다시 보내지 않고 이것을 보인다 */
const result = signal<
  /** sent = 보낸 이번 턴의 글. 그 뒤 값이 달라졌는지 견준다 */
  | { key: string; answer: AiAnswer; sent: string; error?: never }
  | { key: string; error: AiError; answer?: never }
  | null
>(null);

function stopAsking(): void {
  if (!waiting.peek()) return;
  waiting.value = null;
  void getPlatform()
    .ai?.cancel()
    .catch(() => undefined);
}

/** 단추를 누름. 기다리는 중이거나 같은 값으로 받은 답이 있으면 보내지 않는다 */
export async function askAi(): Promise<void> {
  const { ai } = getPlatform();
  const q = question.peek();
  if (!ai || !q?.model || waiting.peek()) return;
  const last = result.peek();
  if (last?.answer && last.key === q.key && last.sent === q.request.input) return;
  const { key, session, provider, model, request } = q;
  const mine = { key, session };
  batch(() => {
    waiting.value = mine;
    result.value = null;
  });
  const done = (r: { answer: AiAnswer; sent: string } | { error: AiError } | null) => {
    // 기다리는 동안 상황이 바뀌어 멈췄다: 늦게 온 답은 버린다
    if (waiting.peek() !== mine) return;
    batch(() => {
      waiting.value = null;
      if (r) result.value = { key, ...r };
    });
  };
  // 앱을 켜고 처음 물을 때는 고른 모델이 아직 있는지부터 본다
  const known = aiModels.peek()[provider];
  const list = known && known !== 'loading' && known.ok ? known : await loadAiModels(provider);
  if (waiting.peek() !== mine) return;
  if (!list.ok) return done({ error: list.error });
  // 사라졌으면 `aiModelGone`이 설정으로 안내한다
  if (!list.models.some((x) => x.id === model)) return done(null);
  const { system, input, schema } = request;
  const r = await ai
    .ask({ provider, model, system, input, schema })
    .catch(() => ({ ok: false, error: 'server' }) as const);
  noteUsage(session, r);
  if (!r.ok) return done(r.error === 'cancelled' ? null : { error: r.error });
  const answer = readAnswer(r.json, request);
  done(answer ? { answer, sent: input } : { error: 'bad-output' });
}

/** 앱의 추천 아래에 보일 것. 물어볼 수 없으면 null */
export const askNow = computed<AskView | null>(() => {
  const q = question.value;
  if (!q) return null;
  if (waiting.value?.key === q.key) return { state: 'waiting' };
  const r = result.value?.key === q.key ? result.value : null;
  if (r?.answer) return answerView(r.answer, planNow.value?.pick, r.sent !== q.request.input);
  if (!q.model || aiModelGone.value) return { state: 'model' };
  return r?.error ? { state: 'error', error: r.error } : { state: 'ready' };
});

// ── 횟수와 토큰 ───────────────────────────────────────────────────────────────

export interface RunUsage extends AiUsage {
  asks: number;
}
const NONE: RunUsage = { asks: 0, input: 0, cached: 0, output: 0 };

/** 이번 육성에서 쓴 양 */
export const askUsage = computed<RunUsage>(
  () => usage.value.value.runs.find((r) => r.id === activeId.value) ?? NONE,
);

/** 보내지 않은 것(키 없음, 앞의 질문을 기다림, 연결 안 됨)은 세지 않는다. 실패나 버린 답도 쓴 토큰은 더한다 */
function noteUsage(id: string, r: { ok: boolean; error?: AiError; usage?: AiUsage }): void {
  if (!r.usage && r.error && ['no-key', 'busy', 'offline'].includes(r.error)) return;
  const add = r.usage ?? NONE;
  void usage
    .update(({ runs }) => {
      const was = runs.find((x) => x.id === id) ?? { id, ...NONE };
      const now = {
        id,
        asks: was.asks + 1,
        input: was.input + add.input,
        cached: was.cached + add.cached,
        output: was.output + add.output,
      };
      return { runs: [...runs.filter((x) => x.id !== id), now].slice(-MAX_RUNS) };
    })
    .catch(() => undefined);
}

// ── 앱 시작 ──────────────────────────────────────────────────────────────────

const wired = signal(false);
/** 앱 시작 때 한 번. `Platform.ai`가 없으면(웹판) 아무것도 하지 않는다 */
export function wireAsk(): (() => void) | undefined {
  if (!getPlatform().ai || wired.peek()) return undefined;
  wired.value = true;
  const offKey = effect(() => {
    const p = aiProvider.value;
    if (p) untracked(() => void refreshAiKey(p));
  });
  // 턴이나 눌러 본 훈련이 바뀌면 멈춘다. 잠깐 읽지 못하는 동안(덮임, 이벤트)은 기다린다: 답은 같은 상황일 때만 보인다
  const offStop = effect(() => {
    const now = question.value;
    const ask = waiting.value;
    const over = state.value.ended || !adviceOn.value;
    if (ask && (over || activeId.value !== ask.session || (now && now.key !== ask.key)))
      untracked(stopAsking);
  });
  return () => {
    offKey();
    offStop();
    stopAsking();
    wired.value = false;
  };
}
