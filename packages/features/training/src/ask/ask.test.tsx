// @vitest-environment jsdom
/** AI에게 물어보기(TRN-17): 언제 보내고 언제 보내지 않는지, 답과 오류, 설정. 제공자는 가짜다(인터넷에 보내지 않는다) */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type * as CaptureNs from '@uma/capture';
import { latestTurn } from '@uma/domain/training';
import type { TrainingMenuRead } from '@uma/domain/training-advice';
import type { AiAnswer, AiAskRequest, AiError, AiModels, Platform } from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import { collectBackup, createMemoryBackend, createStorage } from '@uma/storage';
import { eventHeld, watchFrame } from '../frame-watch.ts';
import { m } from '../messages.ts';
import type { OverlaySnapshot } from '../overlay-model.ts';
import { postOverlayAction } from '../overlay-actions.ts';
import { OverlayView } from '../Overlay.tsx';
import type * as StateNs from '../state.ts';
import type * as MenuNs from '../advice/menu-reads.ts';
import type * as IndexNs from '../index.ts';
import type * as AskNs from './ask-state.ts';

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
    ownerLookup: signal(null),
    loadOwnerLookup: async () => {},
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

const KEY = 'sk-test-비밀-0123456789';
const MODEL = { id: 'claude-x', name: '모델 X' };
const USAGE = { input: 1200, cached: 200, output: 30 };

/** 가짜 제공자. 키는 받기만 하고, 묻기는 시험이 답을 정할 때까지 기다린다 */
const keys = new Set<string>();
const asked: AiAskRequest[] = [];
let answer: ((a: AiAnswer) => void) | null = null;
const listed = vi.fn<(p: string) => Promise<AiModels>>();
const cancel = vi.fn(async () => answer?.({ ok: false, error: 'cancelled' }));
const ai = {
  providers: ['claude', 'gemini'] as const,
  hasKey: async (p: string) => keys.has(p),
  setKey: vi.fn(async (p: string, _key: string) => (keys.add(p), { ok: true as const })),
  clearKey: async (p: string) => void keys.delete(p),
  models: (p: string) => listed(p),
  ask: (req: AiAskRequest) => {
    asked.push(req);
    return new Promise<AiAnswer>((done) => {
      answer = (a) => {
        answer = null;
        done(a);
      };
    });
  },
  cancel,
};

const published: OverlaySnapshot[] = [];
const storage = createStorage(createMemoryBackend());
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

let S: typeof StateNs;
let M: typeof MenuNs;
let K: typeof AskNs;
let feature: typeof IndexNs.default;
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeAll(async () => {
  initRuntime({ storage, platform });
  feature = (await import('../index.ts')).default;
  await storage.register(feature.storage!);
  S = await import('../state.ts');
  M = await import('../advice/menu-reads.ts');
  K = await import('./ask-state.ts');
  (await import('../overlay-state.ts')).wireOverlay();
  K.wireAsk();
});

const readHud = (x: object = {}, n = 1) => {
  S.append(
    {
      kind: 'hud',
      dateText: '클래식급 4월 전반',
      turnsLeft: 8,
      stats: [600, 500, 550, 300, 400],
      skillPt: 100,
      moodText: '양호',
      energy: 80,
      ...x,
    },
    `${S.live.value!.conn}:hud:${n}`,
  );
  watchFrame('training-hud', null);
};
const press = (selected: TrainingMenuRead['selected'], x: Partial<TrainingMenuRead> = {}) =>
  M.noteTrainingMenu(
    { selected, gains: [20, 0, 10, 0, 0], skillPt: 5, failRate: 4, ...x },
    latestTurn(S.state.value)?.turn ?? null,
  );
/** 키·동의·모델까지 정한 상태 */
const setUp = async () => {
  await K.agreeAi('claude');
  await K.saveAiKey('claude', KEY);
  await K.setAiModel('claude', MODEL);
  await tick();
};
const view = () => K.askNow.value;
/** 묻고, 요청이 나갈 때까지 */
const ask = async () => {
  void K.askAi();
  await tick();
};
const reply = async (json: unknown) => {
  answer!({ ok: true, json, usage: USAGE });
  await tick();
};

beforeEach(async () => {
  asked.length = 0;
  answer = null;
  listed.mockReset().mockResolvedValue({ ok: true, models: [MODEL] });
  cancel.mockClear();
  await S.startSession({});
  await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
  readHud();
});
afterEach(async () => {
  cleanup();
  S.stopLive();
  answer?.({ ok: false, error: 'cancelled' });
  await tick();
  await K.clearAiKey('claude');
  await K.clearAiKey('gemini');
  await K.aiSettings.update(() => ({ provider: null, models: {} }));
  eventHeld.value = false;
  K.aiSettingsOpen.value = false;
});

describe('보내는 때', () => {
  it('키가 없으면 단추가 없고, 눌러도 아무것도 나가지 않는다', async () => {
    expect(view()).toBeNull();
    await ask();
    expect(asked).toEqual([]);
    expect(listed).not.toHaveBeenCalled();
    expect(published.at(-1)).not.toHaveProperty('ask');
  });
  it('키가 있어도 누르기 전에는 묻지 않는다. 누르면 정한 글을 한 번만 보낸다', async () => {
    await setUp();
    readHud({ dateText: '클래식급 4월 후반' }, 2);
    expect(view()).toEqual({ state: 'ask' });
    await tick();
    expect(asked).toEqual([]);
    await ask();
    await ask();
    postOverlayAction({ type: 'ask-ai' });
    await new Promise((r) => setTimeout(r, 30));
    expect(view()).toEqual({ state: 'waiting' });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ provider: 'claude', model: MODEL.id });
    expect(asked[0]!.input).toContain('시기: 클래식 4월 후반');
    expect(JSON.stringify(asked)).not.toContain(KEY);
  });
  it('오버레이의 단추도 앱 창에서 한 번만 나간다', async () => {
    await setUp();
    postOverlayAction({ type: 'ask-ai' });
    postOverlayAction({ type: 'ask-ai' });
    await waitFor(() => expect(asked).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 30));
    expect(asked).toHaveLength(1);
  });
  it('버블의 intent도 같은 길이다: 키가 없으면 아무것도, 있으면 한 번만 보내고 답을 기다리지 않는다', async () => {
    const send = () => feature.intents!['training.askAi']!({});
    await send();
    await tick();
    expect(listed).not.toHaveBeenCalled();
    await setUp();
    await send();
    await send();
    await tick();
    expect(asked).toHaveLength(1);
    expect(view()).toEqual({ state: 'waiting' });
  });
  it('같은 상황이면 받은 답을 보이고 다시 보내지 않는다', async () => {
    await setUp();
    await ask();
    await reply({ pick: 1, alt: 2, reason: '체력이 80%라 훈련하기 좋아요' });
    const shown = view();
    expect(shown).toMatchObject({
      state: 'answer',
      title: '스피드 훈련',
      scope: m.ask.unseen,
      reason: '체력이 80%라 훈련하기 좋아요',
      alt: '스태미나 훈련',
    });
    // 이벤트 화면 동안에는 숨고, 돌아오면 그대로다
    eventHeld.value = true;
    expect(view()).toBeNull();
    eventHeld.value = false;
    expect(view()).toEqual(shown);
    await ask();
    expect(asked).toHaveLength(1);
  });
});

describe('상황이 바뀌면', () => {
  it('턴이 바뀌면 멈추고, 늦게 온 답은 버린다. 쓴 토큰은 센다', async () => {
    await setUp();
    await ask();
    cancel.mockImplementationOnce(async () => undefined); // 이미 답이 오는 중이라 멈추지 못했다
    readHud({ dateText: '클래식급 4월 후반' }, 2);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(view()).toEqual({ state: 'ask' });
    await reply({ pick: 1, alt: 0, reason: '' });
    expect(view()).toEqual({ state: 'ask' });
    expect(K.aiDevice.value.value.usage).toMatchObject({ asks: 1, ...USAGE });
    // 새 턴은 다시 물을 수 있다
    await ask();
    expect(asked).toHaveLength(2);
  });
  it('훈련을 더 눌러 보면 멈춘다', async () => {
    await setUp();
    await ask();
    press('speed');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(view()).toEqual({ state: 'ask' });
  });
  it('같은 훈련의 값이 더 읽힌 것으로는 멈추지 않는다', async () => {
    await setUp();
    press('speed', { skillPt: null, failRate: null });
    await ask();
    press('speed');
    expect(asked[0]!.input).toContain('실패율 모름');
    expect(cancel).not.toHaveBeenCalled();
    await reply({ pick: 1, alt: 0, reason: '' });
    expect(view()).toMatchObject({ state: 'answer', title: '스피드 훈련' });
    expect(view()).not.toHaveProperty('scope');
  });
  it('섬 특훈 단추를 늦게 읽어도 멈추지 않는다. 답은 물은 때의 번호로 읽고, 달라졌으니 다시 물을 수 있다', async () => {
    await setUp();
    press('speed');
    await ask();
    const rest = Number(/^(\d+)\. 휴식$/m.exec(asked[0]!.input)![1]);
    press('speed', { islandSpecial: { state: 'ready', friends: 3, hint: false } });
    expect(cancel).not.toHaveBeenCalled();
    expect(view()).toEqual({ state: 'waiting' });
    await reply({ pick: rest, alt: 0, reason: '' });
    expect(view()).toMatchObject({ state: 'answer', title: '휴식', again: 'ask' });
    await ask();
    expect(asked[1]!.input).toMatch(/^\d+\. 섬 특훈$/m);
    await reply({ pick: 1, alt: 0, reason: '' });
    expect(view()).not.toHaveProperty('again');
  });
  it.each([
    ['체력을 새로 읽음', () => readHud({ energy: 40 }, 1), '체력: 40%'],
    ['육성 목적을 바꿈', () => S.setPurpose('factor'), '목적: 인자작'],
  ])('%s: 답을 둔 채 [다시 묻기]를 보인다', async (_, change, text) => {
    await setUp();
    await ask();
    await reply({ pick: 1, alt: 0, reason: '' });
    await ask();
    expect(asked).toHaveLength(1);
    change();
    expect(view()).toMatchObject({ state: 'answer', title: '스피드 훈련', again: 'ask' });
    render(
      <OverlayView snap={published.at(-1)!} clickThrough={false} onAskAi={() => void K.askAi()} />,
    );
    expect(screen.getByRole('button', { name: m.ask.help })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: m.ask.again }));
    await tick();
    expect(asked).toHaveLength(2);
    expect(asked[1]!.input).toContain(text);
  });
  it('다시 묻는 동안에도, 실패해도 앞의 답은 남는다', async () => {
    await setUp();
    await ask();
    await reply({ pick: 1, alt: 0, reason: '' });
    readHud({ energy: 40 }, 1);
    await ask();
    expect(view()).toMatchObject({ title: '스피드 훈련', again: 'waiting' });
    await ask();
    expect(asked).toHaveLength(2);
    answer!({ ok: false, error: 'offline' });
    await tick();
    const failed = { title: '스피드 훈련', again: 'ask', failed: m.ask.error.offline };
    expect(view()).toMatchObject(failed);
    render(<OverlayView snap={published.at(-1)!} clickThrough={false} />);
    expect(screen.getByText(m.ask.error.offline)).toBeTruthy();
    // 새 답을 받으면 바뀌고 이유는 사라진다
    await ask();
    await reply({ pick: 2, alt: 0, reason: '' });
    expect(view()).toMatchObject({ title: '스태미나 훈련' });
    expect(view()).not.toHaveProperty('failed');
  });
  it('이벤트 화면이 떠도 같은 턴이면 기다리고, 연결을 끊으면 멈춘다', async () => {
    await setUp();
    await ask();
    eventHeld.value = true;
    expect(cancel).not.toHaveBeenCalled();
    eventHeld.value = false;
    expect(view()).toEqual({ state: 'waiting' });
    S.stopLive();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe('답과 오류', () => {
  it('앱의 추천과 같으면 그렇다고 적는다', async () => {
    readHud({ energy: 30 }, 2);
    await setUp();
    await ask();
    const n = Number(/^(\d+)\. 휴식$/m.exec(asked[0]!.input)![1]);
    await reply({ pick: n, alt: 0, reason: '체력이 30%예요' });
    expect(view()).toMatchObject({ title: '휴식', same: true, alt: null });
    // 앱의 추천은 그대로 있다
    expect(published.at(-1)).toMatchObject({
      advice: [expect.objectContaining({ kind: 'rest', role: 'pick' })],
      ask: { state: 'answer', same: true },
    });
  });
  it('목록에 없는 번호는 버리고 다시 물을 수 있다', async () => {
    await setUp();
    await ask();
    await reply({ pick: 99, alt: 0, reason: '' });
    expect(view()).toEqual({ state: 'error', text: m.ask.error['bad-output'] });
    await ask();
    expect(asked).toHaveLength(2);
  });
  it.each(Object.keys(m.ask.error) as AiError[])('오류 %s: 짧은 안내', async (error) => {
    await setUp();
    await ask();
    answer!({ ok: false, error, ...(error === 'refused' ? { usage: USAGE } : {}) });
    await tick();
    expect(view()).toMatchObject({ state: 'error', text: m.ask.error[error] });
    expect(m.ask.error[error].length).toBeLessThanOrEqual(40);
    if (error === 'refused') expect(K.aiDevice.value.value.usage).toMatchObject(USAGE);
  });
  it('던져진 오류도 안내로 바꾸고 키를 적지 않는다', async () => {
    await setUp();
    listed.mockRejectedValueOnce(new Error(KEY));
    K.aiModels.value = {};
    await ask();
    expect(view()).toEqual({ state: 'error', text: m.ask.error.server });
    expect(asked).toEqual([]);
  });
});

describe('묻기 전에 정할 것', () => {
  it('모델을 고르지 않았거나 고른 모델이 사라졌으면 설정으로 안내한다', async () => {
    await K.agreeAi('claude');
    await K.saveAiKey('claude', KEY);
    expect(view()).toEqual({ state: 'setup', text: m.ask.setup.model });
    await K.setAiModel('claude', MODEL);
    K.aiModels.value = {};
    listed.mockResolvedValue({ ok: true, models: [{ id: 'other', name: '다른 모델' }] });
    // 목록은 누를 때 확인한다
    expect(view()).toEqual({ state: 'ask' });
    await ask();
    expect(view()).toEqual({ state: 'setup', text: m.ask.setup.gone });
    expect(asked).toEqual([]);
  });
  it('키를 지우면 동의와 답도 지운다', async () => {
    await setUp();
    await ask();
    await K.clearAiKey('claude');
    expect(cancel).toHaveBeenCalled();
    expect(view()).toBeNull();
    expect(K.aiDevice.value.value.consent).toEqual([]);
    expect(K.aiSettings.value.value).toEqual({ provider: 'claude', models: { claude: MODEL } });
  });
  it('백업에는 제공자와 모델만 들어간다', async () => {
    await setUp();
    await ask();
    await reply({ pick: 1, alt: 0, reason: '' });
    const { payloads } = await collectBackup([feature.backup!]);
    const { data } = payloads.get('training') as { data: Record<string, unknown> };
    expect(JSON.stringify(data['training.ai'])).toContain(MODEL.id);
    expect(data).not.toHaveProperty('training.aiDevice');
    const all = JSON.stringify([...payloads]);
    expect(all).not.toContain(KEY);
    expect(all).not.toContain('consent');
  });
});

describe('화면', () => {
  const open = async () => {
    const { AiSettings } = await import('./AiSettings.tsx');
    K.openAiSettings();
    render(<AiSettings />);
  };
  it('동의한 뒤에 키를 받고, 저장한 키는 화면에 남지 않는다', async () => {
    await open();
    expect(screen.queryByLabelText(m.ask.key)).toBeNull();
    expect(screen.getByText(m.ask.notice.hosts.claude)).toBeTruthy();
    expect(screen.queryByText('무료 구간')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Gemini' }));
    expect(await screen.findByText('무료 구간')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Claude' }));
    await waitFor(() => expect(screen.queryByText('무료 구간')).toBeNull());
    fireEvent.click(screen.getByRole('checkbox', { name: m.ask.notice.agree }));
    const box = await screen.findByLabelText<HTMLInputElement>(m.ask.key);
    expect(box.type).toBe('password');
    expect(listed).not.toHaveBeenCalled();
    fireEvent.input(box, { target: { value: ` ${KEY} ` } });
    fireEvent.click(screen.getByRole('button', { name: m.ask.keySave }));
    expect(await screen.findByText(m.ask.keySaved)).toBeTruthy();
    expect(ai.setKey).toHaveBeenLastCalledWith('claude', KEY);
    expect(document.body.innerHTML).not.toContain(KEY);
    // 모델은 말없이 고르지 않는다
    const model = await screen.findByLabelText<HTMLSelectElement>(m.ask.model);
    expect(model.value).toBe('');
    fireEvent.change(model, { target: { value: MODEL.id } });
    await waitFor(() => expect(K.aiSettings.value.value.models.claude).toEqual(MODEL));
    fireEvent.click(screen.getByRole('button', { name: m.ask.keyClear }));
    expect(await screen.findByRole('checkbox', { name: m.ask.notice.agree })).toBeTruthy();
    await waitFor(() => expect(keys.size).toBe(0));
  });
  it('제공자를 고른 적이 없으면 설정에 보이는 제공자가 추천 카드에서도 쓰는 제공자다(D443)', async () => {
    await K.agreeAi('claude');
    await K.saveAiKey('claude', KEY);
    await K.aiSettings.set({ provider: null, models: {} });
    await open();
    expect(screen.getByRole('radio', { name: 'Claude', checked: true })).toBeTruthy();
    expect(K.askNow.value).toEqual({ state: 'setup', text: m.ask.setup.model });
  });

  it('설정을 여는 것만으로는 목록을 받지 않는다. 틀린 키면 알린다', async () => {
    await setUp();
    K.aiModels.value = {};
    listed.mockClear().mockResolvedValue({ ok: false, error: 'bad-key' });
    await open();
    expect(screen.getByLabelText<HTMLSelectElement>(m.ask.model).value).toBe(MODEL.id);
    expect(listed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: m.ask.modelLoad }));
    expect(await screen.findByText(m.ask.error['bad-key'])).toBeTruthy();
  });
  it('오버레이: 보낼 길이 있을 때만 단추가 있고, 설정은 열지 않는다', async () => {
    await setUp();
    const snap = published.at(-1)!;
    const onAskAi = vi.fn();
    const { rerender } = render(<OverlayView snap={snap} clickThrough={false} />);
    expect(screen.queryByRole('button', { name: m.ask.button })).toBeNull();
    rerender(<OverlayView snap={snap} clickThrough={false} onAskAi={onAskAi} />);
    fireEvent.click(screen.getByRole('button', { name: m.ask.button }));
    expect(onAskAi).toHaveBeenCalledTimes(1);
    const setup = { ...snap, ask: { state: 'setup', text: m.ask.setup.model } } as const;
    rerender(<OverlayView snap={setup} clickThrough={false} onAskAi={onAskAi} />);
    expect(screen.getByText(m.ask.setup.model)).toBeTruthy();
    expect(screen.queryByRole('button', { name: m.ask.settings })).toBeNull();
  });
});
