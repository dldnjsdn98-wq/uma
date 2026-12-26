// @vitest-environment jsdom
/** AI에게 물어보기(TRN-17): 언제 보내는지, 버리고 다시 쓰는 답, 오류, 설정과 동의, 키가 남지 않는지 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as CaptureNs from '@uma/capture';
import type {
  AiAnswer,
  AiAskRequest,
  AiError,
  AiModels,
  Platform,
  PlatformAi,
} from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import { collectBackup, createMemoryBackend, createStorage, type Storage } from '@uma/storage';
import type { TrainingMenuRead } from '@uma/domain/training-advice';
import type { StatName } from '@uma/domain/training';
import { eventHeld, stalled, watchFrame } from '../frame-watch.ts';
import { m } from '../messages.ts';
import { OverlayView } from '../Overlay.tsx';
import type { OverlaySnapshot } from '../overlay-model.ts';
import { postOverlayAction } from '../overlay-actions.ts';
import type * as StateNs from '../state.ts';
import type * as MenuNs from '../advice/menu-reads.ts';
import type * as AdviceNs from '../advice/advice-state.ts';
import type * as AskNs from './ask-state.ts';
import { AskCard } from './AskCard.tsx';
import { AskSettings } from './AskSettings.tsx';

vi.mock('../data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    catalog: signal(null),
    skills: signal(null),
    tiers: signal(null),
    skillNames: signal([]),
    deckEvents: signal(null),
    scenarios: signal([]),
    loadFailed: signal({ base: false, events: false }),
    races: signal([]),
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    titleLookup: signal(() => []),
    loadTitleLookup: () => {},
    names: { card: () => undefined, support: () => undefined, supportName: () => undefined },
  };
});
vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (b: string) => b,
  frameAnalyzerClient: () => ({}),
}));
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => null }));
vi.mock('@uma/capture', async (orig) => ({
  ...(await orig<typeof CaptureNs>()),
  createCapturePipeline: () => ({
    run: () => new Promise<void>(() => {}),
    pause() {},
    resume() {},
    stop() {},
  }),
}));
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { scenarioGimmicks: signal(null), activeGuideTargets: signal(null) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null), goalList: signal([]) };
});

const KEY = 'sk-secret-0123456789';
const MODELS: AiModels = {
  ok: true,
  models: [
    { id: 'm1', name: '모델 하나' },
    { id: 'm2', name: '모델 둘' },
  ],
};
const good = (x: object = {}): AiAnswer => ({
  ok: true,
  json: { pick: 1, alt: 0, reason: '스피드가 가장 많이 올라요', ...x },
  usage: { input: 100, cached: 10, output: 5 },
});

/** 가짜 Platform.ai: 답을 시험이 정한 때에 준다 */
const fake = {
  key: null as string | null,
  models: MODELS as AiModels,
  asked: [] as AiAskRequest[],
  modelCalls: 0,
  cancels: 0,
  answer: (() => Promise.resolve(good())) as () => Promise<AiAnswer>,
};
const ai: PlatformAi = {
  providers: ['claude', 'gemini'],
  hasKey: async (p) => p === 'claude' && !!fake.key,
  setKey: async (_, key) => {
    if (/[^\x21-\x7e]/.test(key)) return { ok: false, error: 'bad-format' };
    fake.key = key;
    return { ok: true };
  },
  clearKey: async () => void (fake.key = null),
  models: async () => (fake.modelCalls++, fake.models),
  ask: (req) => (fake.asked.push(req), fake.answer()),
  cancel: async () => void fake.cancels++,
};

const published: OverlaySnapshot[] = [];
let storage: Storage;
let S: typeof StateNs;
let M: typeof MenuNs;
let V: typeof AdviceNs;
let A: typeof AskNs;

beforeAll(async () => {
  storage = createStorage(createMemoryBackend());
  const platform = {
    kind: 'electron',
    capabilities: new Set(),
    has: () => false,
    info: { appVersion: '0', os: 'test' },
    ai,
    overlay: {
      onState: (cb: (s: unknown) => void) => (cb({ open: true, clickThrough: false }), () => {}),
      publish: (_: string, d: OverlaySnapshot) => void published.push(d),
    },
  } as unknown as Platform;
  initRuntime({ storage, platform });
  await storage.register((await import('../index.ts')).default.storage!);
  S = await import('../state.ts');
  M = await import('../advice/menu-reads.ts');
  V = await import('../advice/advice-state.ts');
  A = await import('./ask-state.ts');
  (await import('../overlay-state.ts')).wireOverlay();
  A.wireAsk();
});

let hud = 0;
const readHud = (dateText = '클래식급 4월 전반', x: object = {}) =>
  S.append(
    {
      kind: 'hud',
      dateText,
      turnsLeft: 8,
      stats: [600, 500, 550, 300, 400],
      skillPt: 100,
      moodText: '양호',
      energy: 80,
      ...x,
    } as never,
    `${S.live.value!.conn}:hud:${++hud}`,
  );
const press = (selected: StatName, x: Partial<TrainingMenuRead> = {}) =>
  M.noteTrainingMenu(
    { selected, gains: [10, 0, 5, 0, 0], skillPt: 2, failRate: 0, ...x } as TrainingMenuRead,
    V.adviceInput.value?.turn?.turn ?? null,
  );
const setUp = async (model: string | null = 'm1') => {
  fake.key = KEY;
  await A.setAiProvider('claude');
  if (model) await A.setAiModel('claude', model);
  await A.refreshAiKey('claude');
};
const flush = () => new Promise((r) => setTimeout(r, 0));
const state = () => A.askNow.value?.state ?? null;
/** 시험이 부를 때 답하는 질문 */
const held = () => {
  let give!: (a: AiAnswer) => void;
  fake.answer = () => new Promise((r) => (give = r));
  return (a: AiAnswer) => (give(a), flush());
};

beforeEach(async () => {
  Object.assign(fake, { key: null, models: MODELS, asked: [], modelCalls: 0, cancels: 0 });
  fake.answer = () => Promise.resolve(good());
  published.length = 0;
  await S.startSession({});
  await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
  readHud();
  watchFrame('training-hud', null);
});
afterEach(async () => {
  cleanup();
  stalled.value = false;
  eventHeld.value = false;
  await A.clearAiKey('claude');
  await S.settings.update(({ ai: _, advice: _a, ...rest }) => rest);
  S.stopLive();
});

describe('언제 보내는지', () => {
  it('키가 없으면 카드가 없고, 눌러도 요청이 나가지 않는다', async () => {
    await A.setAiProvider('claude');
    await A.setAiModel('claude', 'm1');
    await flush();
    expect(A.askNow.value).toBeNull();
    await A.askAi();
    expect([fake.asked.length, fake.modelCalls]).toEqual([0, 0]);
    expect(published.every((s) => !s.ask)).toBe(true);
  });

  it('키가 있어도 누르기 전에는 턴이 바뀌고 훈련을 눌러 봐도 아무 요청도 나가지 않는다', async () => {
    await setUp();
    press('speed');
    readHud('클래식급 4월 후반');
    watchFrame('training-hud', null);
    press('power');
    await flush();
    expect(state()).toBe('ready');
    expect([fake.asked.length, fake.modelCalls]).toEqual([0, 0]);
  });

  it('모델을 고르지 않았으면 보내지 않고 설정으로 안내한다', async () => {
    await setUp(null);
    expect(state()).toBe('model');
    await A.askAi();
    expect([fake.asked.length, fake.modelCalls]).toEqual([0, 0]);
  });

  it('고른 모델이 목록에서 사라졌으면 묻지 않고 설정으로 안내한다', async () => {
    await setUp('old');
    expect(state()).toBe('ready');
    await A.askAi();
    expect(fake.asked).toHaveLength(0);
    expect(state()).toBe('model');
  });

  it('여러 번 눌러도, 오버레이에서 함께 눌러도 한 번만 나간다', async () => {
    await setUp();
    const give = held();
    void A.askAi();
    void A.askAi();
    postOverlayAction({ type: 'ask-ai' });
    postOverlayAction({ type: 'ask-ai' });
    await new Promise((r) => setTimeout(r, 30));
    expect(state()).toBe('waiting');
    expect(fake.asked).toHaveLength(1);
    await give(good());
    expect(state()).toBe('done');
    // 같은 상황이면 받은 답을 보인다
    await A.askAi();
    expect(fake.asked).toHaveLength(1);
  });

  it('오버레이의 단추로도 앱 창이 보낸다', async () => {
    await setUp();
    postOverlayAction({ type: 'ask-ai' });
    await vi.waitFor(() => expect(state()).toBe('done'));
    expect(fake.asked).toHaveLength(1);
  });

  it('보내는 것은 제공자, 모델, 만든 글, 답의 모양뿐이다', async () => {
    await setUp();
    await A.askAi();
    expect(Object.keys(fake.asked[0]!).sort()).toEqual([
      'input',
      'model',
      'provider',
      'schema',
      'system',
    ]);
    expect(fake.asked[0]).toMatchObject({ provider: 'claude', model: 'm1' });
  });
});

describe('답을 버릴 때', () => {
  it.each([
    [
      '턴이 바뀜',
      () => {
        readHud('클래식급 4월 후반');
        watchFrame('training-hud', null);
      },
    ],
    ['훈련을 눌러 봄', () => press('speed')],
    ['추천을 끔', () => V.setAdviceOn(false)],
    ['다른 육성을 시작함', () => S.startSession({})],
    ['육성을 끝냄', () => S.endSession()],
    ['모델을 바꿈', () => A.setAiModel('claude', 'm2')],
    ['키를 지움', () => A.clearAiKey('claude')],
  ])('기다리는 동안 %s', async (_, change) => {
    await setUp();
    const give = held();
    const session = S.activeId.value;
    void A.askAi();
    await flush();
    expect(state()).toBe('waiting');
    await change();
    await flush();
    expect(fake.cancels).toBe(1);
    await give(good());
    expect(state()).not.toBe('done');
    expect(state()).not.toBe('waiting');
    // 버린 답도 쓴 토큰은 센다
    if (S.activeId.value === session)
      expect(A.askUsage.value).toMatchObject({ asks: 1, input: 100, cached: 10, output: 5 });
  });

  it('같은 훈련의 못 읽은 값을 나중에 읽거나 잠깐 읽지 못한 것으로는 버리지 않는다', async () => {
    await setUp();
    press('speed', { failRate: null });
    const give = held();
    void A.askAi();
    await flush();
    press('speed');
    stalled.value = true;
    expect(A.askNow.value).toBeNull();
    stalled.value = false;
    await give(good());
    expect(fake.cancels).toBe(0);
    expect(state()).toBe('done');
  });

  it('섬 특훈 단추를 늦게 읽은 것으로는 버리지 않는다', async () => {
    await setUp();
    press('speed');
    const give = held();
    void A.askAi();
    await flush();
    press('speed', { islandSpecial: { state: 'ready', friends: 2, hint: false } });
    expect(state()).toBe('waiting');
    await give(good());
    expect(state()).toBe('done');
  });

  it('물은 뒤 체력을 새로 읽으면 답은 두고 다시 물을 수 있다', async () => {
    await setUp();
    await A.askAi();
    expect(A.askNow.value).not.toHaveProperty('changed');
    readHud('클래식급 4월 전반', { energy: 20 });
    expect(A.askNow.value).toMatchObject({ state: 'done', changed: true });
    render(<AskCard view={A.askNow.value!} onAsk={() => {}} />);
    expect(screen.getByRole('button', { name: m.ask.again })).toBeTruthy();
    await A.askAi();
    expect(fake.asked).toHaveLength(2);
    expect(A.askNow.value).not.toHaveProperty('changed');
  });

  it('답을 받은 뒤 훈련을 더 눌러 보면 다시 물을 수 있고, 새 턴에는 보이지 않는다', async () => {
    await setUp();
    await A.askAi();
    expect(state()).toBe('done');
    press('power');
    expect(state()).toBe('ready');
    await A.askAi();
    expect(fake.asked).toHaveLength(2);
    readHud('클래식급 4월 후반');
    watchFrame('training-hud', null);
    expect(state()).toBe('ready');
  });
});

describe('오류', () => {
  const errors = Object.keys(m.ask.errors).filter((e) => e !== 'cancelled') as AiError[];
  it.each(errors)('%s: 짧은 안내가 나오고 앱의 추천은 남는다', async (error) => {
    await setUp();
    const before = V.adviceNow.value;
    fake.answer = async () => ({ ok: false, error });
    await A.askAi();
    expect(A.askNow.value).toEqual({ state: 'error', error });
    expect(V.adviceNow.value).toEqual(before);
    render(<AskCard view={A.askNow.value!} onAsk={() => {}} onSettings={() => {}} />);
    expect(screen.getByRole('status').textContent).toBe(m.ask.errors[error]);
    expect(m.ask.errors[error].length).toBeLessThanOrEqual(40);
    const setup = error === 'no-key' || error === 'bad-key';
    expect(screen.getByRole('button').textContent).toBe(setup ? m.ask.settings.open : m.ask.again);
  });

  it('쓸 수 없는 답은 bad-output이다. 실패해도 쓴 토큰은 더하고, 보내지 않은 것은 세지 않는다', async () => {
    await setUp();
    fake.answer = async () => good({ pick: 99 });
    await A.askAi();
    expect(A.askNow.value).toEqual({ state: 'error', error: 'bad-output' });
    fake.answer = async () => ({
      ok: false,
      error: 'refused',
      usage: { input: 50, cached: 0, output: 1 },
    });
    await A.askAi();
    fake.answer = async () => ({ ok: false, error: 'offline' });
    await A.askAi();
    await flush();
    expect(A.askUsage.value).toMatchObject({ asks: 2, input: 150, cached: 10, output: 6 });
  });

  it('키 문제는 모델 목록을 다시 받으면 풀린다', async () => {
    await setUp();
    fake.answer = async () => ({ ok: false, error: 'bad-key' });
    await A.askAi();
    await A.loadAiModels('claude');
    expect(state()).toBe('ready');
  });

  it('키를 지우지 못하면 알리고 모델 목록은 그대로 둔다', async () => {
    await setUp();
    await A.loadAiModels('claude');
    const clear = vi.spyOn(ai, 'clearKey').mockRejectedValue(new Error());
    expect(await A.clearAiKey('claude')).toBe(false);
    expect(A.aiModels.value.claude).toEqual(MODELS);
    clear.mockRestore();
  });

  it('모델 목록을 못 받으면 그 오류를 보이고 묻지 않는다. 던져도 멈추지 않는다', async () => {
    await setUp();
    fake.models = { ok: false, error: 'bad-key' };
    await A.askAi();
    expect(A.askNow.value).toEqual({ state: 'error', error: 'bad-key' });
    expect(fake.asked).toHaveLength(0);
    fake.models = MODELS;
    fake.answer = () => Promise.reject(new Error(KEY));
    await A.askAi();
    expect(A.askNow.value).toEqual({ state: 'error', error: 'server' });
  });
});

describe('카드', () => {
  it('앱의 추천과 같으면 같은 추천이라고 적고, 이유가 버려지면 고른 행동만 보인다', async () => {
    await setUp();
    readHud('클래식급 4월 전반', { energy: 20 });
    expect(V.planNow.value?.pick?.kind).toBe('rest');
    fake.answer = async () => good({ pick: 6, reason: '체력이 20%라 쉬는 것이 좋아요' });
    await A.askAi();
    expect(A.askNow.value).toEqual({
      state: 'done',
      title: '휴식',
      same: true,
      reason: '체력이 20%라 쉬는 것이 좋아요',
    });
    press('power');
    fake.answer = async () => good({ pick: 4, alt: 1, reason: '성공 확률 99%' });
    await A.askAi();
    expect(A.askNow.value).toEqual({
      state: 'done',
      title: '근성 훈련',
      unpressed: true,
      alt: '스피드 훈련',
    });
  });

  it('오버레이는 묻기만 한다: 모델과 키는 앱에서 하라고 안내한다', async () => {
    await setUp();
    const onAskAi = vi.fn();
    const show = () =>
      render(<OverlayView snap={published.at(-1)!} clickThrough={false} onAskAi={onAskAi} />);
    show();
    fireEvent.click(screen.getByRole('button', { name: m.ask.action }));
    expect(onAskAi).toHaveBeenCalledOnce();
    cleanup();
    await A.setAiModel('claude', 'old');
    await A.askAi();
    show();
    expect(screen.getByText(m.ask.model)).toBeTruthy();
    expect(screen.queryByRole('button', { name: m.ask.settings.open })).toBeNull();
    expect(screen.queryByRole('button', { name: m.ask.action })).toBeNull();
  });

  it('앱으로 보내는 길이 없으면 단추가 없다', () => {
    render(<AskCard view={{ state: 'ready' }} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('설정', () => {
  const open = () => render(<AskSettings open onClose={() => {}} />);
  const consent = (p: 'claude' | 'gemini') => m.ask.settings.consent(p);

  it('제공자를 고르기 전에는 키 칸이 없고, 고르면 보내는 곳과 요금을 보인 뒤 동의해야 키를 받는다', async () => {
    open();
    expect(screen.queryByLabelText(m.ask.settings.key)).toBeNull();
    fireEvent.change(screen.getByLabelText(m.ask.settings.provider), {
      target: { value: 'claude' },
    });
    const key = (await screen.findByLabelText(m.ask.settings.key)) as HTMLInputElement;
    for (const line of consent('claude')) expect(screen.getByText(line)).toBeTruthy();
    expect(consent('claude').join()).toContain('직접 고친 기믹 이름은 적은 그대로 나가요');
    expect(consent('claude').join()).toContain('모델 목록을 받을 때');
    expect(consent('claude').join()).toContain('api.anthropic.com');
    expect(consent('gemini').join()).toMatch(/서비스 개선.*만 18세/);
    expect([key.disabled, key.type]).toEqual([true, 'password']);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(key.disabled).toBe(false);
    fireEvent.input(key, { target: { value: '한글 키' } });
    fireEvent.click(screen.getByRole('button', { name: m.ask.settings.save }));
    expect(await screen.findByText(m.ask.settings.keyErrors['bad-format'])).toBeTruthy();
    fireEvent.input(key, { target: { value: ` ${KEY} ` } });
    fireEvent.click(screen.getByRole('button', { name: m.ask.settings.save }));
    // 모델은 고르지 않은 채로 둔다
    const model = (await screen.findByLabelText(m.ask.settings.model)) as HTMLSelectElement;
    expect(model.value).toBe('');
    expect(fake.key).toBe(KEY);
    expect(A.aiModel.value).toBeNull();
    fireEvent.change(model, { target: { value: 'm2' } });
    await waitFor(() => expect(A.aiModel.value).toBe('m2'));
    // 지우면 동의부터 다시 받는다
    fireEvent.click(screen.getByRole('button', { name: m.ask.settings.clear }));
    expect(((await screen.findByRole('checkbox')) as HTMLInputElement).checked).toBe(false);
    expect(fake.key).toBeNull();
    expect((screen.getByLabelText(m.ask.settings.key) as HTMLInputElement).value).toBe('');
  });

  it('제공자를 바꾸면 그 제공자의 동의를 따로 받는다', async () => {
    await setUp();
    open();
    await screen.findByLabelText(m.ask.settings.model);
    fireEvent.change(screen.getByLabelText(m.ask.settings.provider), {
      target: { value: 'gemini' },
    });
    expect(await screen.findByText(/만 18세/)).toBeTruthy();
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });

  it('이번 육성에서 물은 횟수와 토큰을 보인다. 돈으로 바꾸지 않는다', async () => {
    await setUp();
    await A.askAi();
    await flush();
    open();
    const region = screen.getByRole('region', { name: m.ask.settings.usage });
    expect(region.textContent).toContain('100');
    expect(region.textContent).not.toMatch(/원|\$|달러/);
    await S.startSession({});
    await waitFor(() => expect(A.askUsage.value.asks).toBe(0));
  });
});

it('키는 백업, 저장소, 오버레이에 보내는 값, 보낸 글, 로그에 없다', async () => {
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) =>
    vi.spyOn(console, k).mockImplementation(() => {}),
  );
  await A.setAiProvider('claude');
  await A.saveAiKey('claude', KEY);
  await A.setAiModel('claude', 'm1');
  await A.askAi();
  await flush();
  const training = (await import('../index.ts')).default;
  const backup = await collectBackup([training.backup!]);
  const saved = JSON.stringify([...backup.payloads.values()]);
  expect(saved).toContain('"provider":"claude"');
  expect(saved).not.toContain('askUsage');
  const all = JSON.stringify([
    saved,
    await storage.snapshot(),
    published,
    fake.asked,
    A.askNow.value,
    logs.flatMap((l) => l.mock.calls),
  ]);
  expect(all).not.toContain(KEY);
  logs.forEach((l) => l.mockRestore());
});
