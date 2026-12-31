/**
 * AI에게 물어보기(TRN-17)의 상태. 요청은 앱 창의 `askAi`에서만 나간다: 오버레이·버블의 단추도 여기로 온다.
 * 사용자가 누르기 전에는 아무것도 보내지 않는다(모델 목록도 키를 저장하거나 [목록 불러오기]·[AI에게 물어보기]를 누를 때만 받는다).
 * 보낸 글과 키는 기록하지 않는다
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import { DEBUT_TURN, resolveScenario } from '@uma/domain/training';
import { askRequest, readAnswer, type AiAnswer, type AskRequest } from '@uma/domain/training-ai';
import type { AiError, AiKeyResult, AiModel, AiProvider, AiUsage } from '@uma/platform';
import { getPlatform, persisted } from '@uma/runtime';
import { adviceInput, adviceNow, adviceOff, adviceOn, planNow } from '../advice/advice-state.ts';
import { names, scenarios } from '../data.ts';
import { activeId, live, state } from '../state.ts';
import { aiDeviceStore, aiStore } from '../store.ts';
import { m } from '../messages.ts';
import { answerView, errorView, type AskView } from './view.ts';

type PerProvider<T> = Partial<Record<AiProvider, T>>;

export const aiSettings = persisted(aiStore);
export const aiDevice = persisted(aiDeviceStore);
/** 키를 저장해 둔 제공자 */
export const aiKeys = signal<PerProvider<boolean>>({});
interface ModelList {
  models?: readonly AiModel[];
  loading?: true;
  error?: AiError;
}
/** 이번 실행에서 받은 모델 목록 */
export const aiModels = signal<PerProvider<ModelList | undefined>>({});

export const aiSettingsOpen = signal(false);
export const openAiSettings = () => void (aiSettingsOpen.value = true);

/** 쓰는 제공자: 고른 것, 없거나 이 기기에서 못 쓰면 첫 번째. 설정 화면도 이것을 보인다(D443) */
export const aiProvider = computed<AiProvider | null>(() => {
  const all = getPlatform().ai?.providers ?? [];
  const { provider } = aiSettings.value.value;
  return provider && all.includes(provider) ? provider : (all[0] ?? null);
});

interface Situation {
  /**
   * 같으면 같은 상황이다: 받을 곳, 턴, 눌러 본 훈련. 바뀌면 기다리던 질문과 답을 버린다.
   * 같은 턴에 값이나 고를 수 있는 행동(섬 특훈 단추)을 뒤늦게 더 읽은 것, 덱을 고친 것으로는 버리지 않는다: 버리면 요금만 나간다.
   * 그때는 답을 둔 채 다시 물을 수 있게 한다(`Outcome.sent`)
   */
  key: string;
  session: string;
  provider: AiProvider;
  model: AiModel | null;
  request: AskRequest;
}

/** 지금 물을 수 있는 것. 키가 없으면 만들지도 않는다 */
const situation = computed<Situation | null>(() => {
  const { models } = aiSettings.value.value;
  const provider = aiProvider.value;
  const session = activeId.value;
  if (!provider || !session || !aiKeys.value[provider]) return null;
  const advice = adviceInput.value;
  const plan = planNow.value;
  if (!advice || !plan) return null;
  const told = (role: 'pick' | 'alt') => adviceNow.value.find((a) => a.role === role)?.reason;
  const request = askRequest({
    advice,
    off: adviceOff.value,
    plan,
    told: { pick: told('pick') ?? null, alt: told('alt') ?? null },
    names: {
      scenario: resolveScenario(state.value.deck.scenario, scenarios.value)?.nameKo ?? null,
      card: names.card,
      support: names.support,
    },
  });
  if (!request) return null;
  const model = models[provider] ?? null;
  const key = JSON.stringify([
    session,
    provider,
    model?.id,
    advice.turn?.turn,
    // 데뷔 전의 턴은 모두 같은 값이라 남은 턴으로 가른다
    advice.turn?.turn === DEBUT_TURN && advice.turn.turnsLeft,
    request.actions.flatMap((a) => (a.kind === 'training' && a.pressed ? a.stat : [])),
  ]);
  return { key, session, provider, model, request };
});

/** 기다리는 질문. 상황이 바뀌면 null이 되고, 늦게 온 답은 버린다 */
const waiting = signal<{ key: string } | null>(null);
/** sent = 답을 받은 질문에 보낸 글 */
interface Answered {
  answer: AiAnswer;
  sent: string;
}
type Outcome = Answered | { error: AiError };
/** 다시 묻다 실패하면 앞의 답(got)과 이유(error)가 함께 있다 */
interface Result {
  key: string;
  got?: Answered | undefined;
  error?: AiError;
}
/** 보내는 글 전체. 답을 받은 글과 다르면 그사이 값이 달라진 것이다 */
const textOf = ({ system, input }: AskRequest) => JSON.stringify([system, input]);
const result = signal<Result | null>(null);

/** 묻기 전에 설정에서 정할 것 */
const setupOf = ({ provider, model }: Situation): string | null => {
  const list = aiModels.value[provider]?.models;
  if (!aiDevice.value.value.consent.includes(provider)) return m.ask.setup.consent;
  if (!model) return m.ask.setup.model;
  return list && !list.some((x) => x.id === model.id) ? m.ask.setup.gone : null;
};

/** 카드에 보일 것. 이 기능이 없거나 키가 없거나 물을 수 없는 턴이면 null */
export const askNow = computed<AskView | null>(() => {
  const s = situation.value;
  if (!s) return null;
  const r = result.value?.key === s.key ? result.value : null;
  const answered = (again?: 'ask' | 'waiting') =>
    r?.got && answerView(r.got.answer, planNow.value, { again, failed: r.error });
  if (waiting.value?.key === s.key) return answered('waiting') ?? { state: 'waiting' };
  const setup = setupOf(s);
  if (setup) return { state: 'setup', text: setup };
  return (
    answered(r?.got?.sent !== textOf(s.request) ? 'ask' : undefined) ??
    (r?.error ? errorView(r.error) : { state: 'ask' })
  );
});

/** 앞의 질문이 끝난 뒤에 다음 것을 보낸다 */
let queue: Promise<void> = Promise.resolve();

/** 누를 때만 부른다. 기다리는 중이거나, 답을 받은 뒤 달라진 값이 없으면 아무것도 보내지 않는다 */
export function askAi(): Promise<void> {
  const s = situation.value;
  const view = askNow.value;
  const open =
    view?.state === 'ask' ||
    view?.state === 'error' ||
    (view?.state === 'answer' && view.again === 'ask');
  if (!s || !open) return queue;
  const mine = (waiting.value = { key: s.key });
  return (queue = queue.then(() => send(s, mine)));
}

async function send(s: Situation, mine: { key: string }): Promise<void> {
  const ai = getPlatform().ai;
  const stale = () => waiting.value !== mine;
  const finish = (r: Outcome | null) => {
    if (stale()) return;
    // 다시 물은 것이 실패해도 요금을 내고 받은 답은 지우지 않는다
    const got = result.value?.key === s.key ? result.value.got : undefined;
    if (!r) result.value = got ? { key: s.key, got } : null;
    else if ('answer' in r) result.value = { key: s.key, got: r };
    else result.value = { key: s.key, got, error: r.error };
    waiting.value = null;
  };
  if (!ai || !s.model || stale()) return finish(null);
  // 고른 모델이 사라졌는지는 실행마다 한 번 확인한다
  const missing = await loadModels(s.provider);
  if (stale()) return;
  if (missing) return finish({ error: missing });
  if (setupOf(s)) return finish(null);
  const { system, input, schema } = s.request;
  const r = await ai
    .ask({ provider: s.provider, model: s.model.id, system, input, schema })
    .catch(() => ({ ok: false, error: 'server', usage: undefined }) as const);
  // 버린 답도 요금은 나갔다
  if (r.ok || (r.error !== 'busy' && r.error !== 'no-key')) await addUsage(s.session, r.usage);
  if (!r.ok) {
    if (r.error === 'server') setModels(s.provider, undefined);
    return finish({ error: r.error });
  }
  const answer = readAnswer(r.json, s.request);
  finish(answer ? { answer, sent: textOf(s.request) } : { error: 'bad-output' });
}

const addUsage = (session: string, add?: AiUsage): Promise<unknown> =>
  aiDevice
    .update((d) => {
      const u =
        d.usage?.session === session
          ? d.usage
          : { session, asks: 0, input: 0, cached: 0, output: 0 };
      return {
        ...d,
        usage: {
          session,
          asks: u.asks + 1,
          input: u.input + (add?.input ?? 0),
          cached: u.cached + (add?.cached ?? 0),
          output: u.output + (add?.output ?? 0),
        },
      };
    })
    .catch(() => undefined);

/** 기다리는 질문을 버린다 */
function drop(): void {
  if (!waiting.value) return;
  waiting.value = null;
  void getPlatform()
    .ai?.cancel()
    .catch(() => undefined);
}

const setModels = (p: AiProvider, list: ModelList | undefined) => {
  aiModels.value = { ...aiModels.value, [p]: list };
};

/** 이번 실행에서 받은 목록이 없으면 받는다. 실패하면 이유 */
export async function loadModels(p: AiProvider): Promise<AiError | null> {
  const list = aiModels.value[p];
  if (list?.models) return null;
  const mine: ModelList = { loading: true };
  setModels(p, mine);
  const r = await getPlatform()
    .ai!.models(p)
    .catch(() => ({ ok: false, error: 'server' }) as const);
  // 받는 사이 키를 바꾸거나 지웠으면 앞의 키로 받은 목록은 쓰지 않는다
  if (aiModels.value[p] === mine) setModels(p, r.ok ? { models: r.models } : { error: r.error });
  return r.ok ? null : r.error;
}

export const setAiProvider = (provider: AiProvider): Promise<void> =>
  aiSettings.update((s) => ({ ...s, provider })).catch(() => undefined);

export const setAiModel = (p: AiProvider, model: AiModel): Promise<void> =>
  aiSettings
    .update((s) => ({ provider: p, models: { ...s.models, [p]: model } }))
    .catch(() => undefined);

const setConsent = (p: AiProvider, on: boolean): Promise<void> =>
  aiDevice.update((d) => {
    const rest = d.consent.filter((x) => x !== p);
    return { ...d, consent: on ? [...rest, p] : rest };
  });
export const agreeAi = (p: AiProvider): Promise<void> => setConsent(p, true).catch(() => undefined);

/** 동의한 뒤에만 부른다. 키는 넘기기만 하고 들고 있지 않는다 */
export async function saveAiKey(p: AiProvider, key: string): Promise<AiKeyResult> {
  const r = await getPlatform().ai!.setKey(p, key);
  if (!r.ok) return r;
  setModels(p, undefined);
  aiKeys.value = { ...aiKeys.value, [p]: true };
  await setAiProvider(p);
  // 맞는 키인지는 이것으로 확인한다
  void loadModels(p);
  return r;
}

/** 키와 동의를 함께 지운다. 기다리는 질문과 받은 답도 버린다 */
export async function clearAiKey(p: AiProvider): Promise<void> {
  drop();
  // 동의가 먼저다: 키를 지우다 실패해도 동의 없이는 보내지 않는다
  await setConsent(p, false);
  await getPlatform().ai!.clearKey(p);
  aiKeys.value = { ...aiKeys.value, [p]: false };
  setModels(p, undefined);
  result.value = null;
}

/** 저장해 둔 키가 있는지 보고(인터넷에 보내지 않는다), 상황이 바뀌면 기다리는 질문을 버린다. 앱 시작 때 한 번 */
export function wireAsk(): (() => void) | undefined {
  const { ai } = getPlatform();
  if (!ai) return undefined;
  for (const p of ai.providers)
    void ai.hasKey(p).then(
      // 확인하는 사이 저장하거나 지운 것이 더 새것이다
      (has) => void (aiKeys.value = { [p]: has, ...aiKeys.value }),
      () => undefined,
    );
  const stop = effect(() => {
    const s = situation.value;
    // 이벤트 화면이나 잠깐 못 읽는 동안에는(s 없음) 같은 턴일 수 있어 기다린다
    const over = !activeId.value || !live.value || state.value.ended || !adviceOn.value;
    untracked(() => {
      if (over || (s && s.key !== waiting.value?.key)) drop();
    });
  });
  return () => {
    stop();
    drop();
  };
}
