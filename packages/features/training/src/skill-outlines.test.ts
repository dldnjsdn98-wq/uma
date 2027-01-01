import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrainingSkillRow } from '@uma/schema/capture';
import type { Platform } from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import type * as StateNs from './state.ts';
import type * as OutlinesNs from './screen-marks.ts';
import {
  keepWatching,
  onScreen,
  onSkillRead,
  onSkillRows,
  skillRows,
  watchRows,
} from './skill-rows.ts';

vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  const { buildSkillDictionary } = await import('@uma/domain/training');
  return {
    catalog: signal(null),
    skills: signal(buildSkillDictionary([{ id: '200762', name: '외장 탱크', cost: 180 }])),
    skillNames: signal([]),
    deckEvents: signal(null),
    tiers: signal({
      byId: (id: string) => (id === '200762' ? { id, name: '외장 탱크', cost: 180 } : undefined),
      family: (id: string) => [id],
      lower: () => [],
    }),
    scenarios: signal([]),
    titleLookup: signal(null),
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    loadTitleLookup: () => {},
    ownerLookup: signal(null),
    loadOwnerLookup: async () => {},
    names: { card: () => undefined, support: () => undefined },
  };
});
vi.mock('@uma/workers/vision', () => ({}));
vi.mock('@uma/workers/ocr', () => ({}));
vi.mock('@uma/feature-shell/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { appSettings: signal({ skillOutlines: true, showPreview: false }) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    activeGoalProfile: signal({ index: { '200762': 0 }, skills: [{ grade: 'required' }] }),
  };
});

const row = (sure = true): TrainingSkillRow => ({
  key: 'k1:0',
  rect: [0.1, 0.2, 0.8, 0.1],
  name: '외장 탱크',
  sure,
});
const rows = (list: TrainingSkillRow[], moving = false) =>
  onSkillRows({ type: 'training-skill-rows', at: 0, moving, rows: list });
const box = { rect: { x: 0.1, y: 0.2, w: 0.8, h: 0.1 }, tone: 'required', label: '필수' };

const sent: unknown[] = [];
let works = true;
/** 네이티브가 '다시 그릴 수 있다'고 알리는 구독들 */
const lost = new Set<() => void>();
let S: typeof StateNs;
let O: typeof OutlinesNs;
beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({
    storage,
    platform: {
      kind: 'android',
      capabilities: new Set(),
      has: () => false,
      info: { appVersion: '0', os: 'test' },
      overlay: {
        setOutlines: async (x: unknown) => {
          sent.push(x);
          return works;
        },
        onOutlinesLost: (cb: () => void) => {
          lost.add(cb);
          return () => lost.delete(cb);
        },
      },
    } as unknown as Platform,
  });
  const feature = (await import('./index.ts')).default;
  await storage.register(feature.storage!);
  S = await import('./state.ts');
  O = await import('./screen-marks.ts');
});
beforeEach(() => {
  S.live.value = {
    source: {},
    pipeline: { stop() {}, pause() {}, resume() {} },
    conn: 'c',
    keeper: {
      hold: async () => {},
      settle() {},
      save: async () => ({ status: 'none' }),
      close() {},
    },
    inFlight: { frame: null, resuming: false, from: null },
  } as never;
  S.paused.value = false;
  S.screenKind.value = 'training-skills';
  onScreen('training-skills');
});

describe('목표 스킬 테두리 보내기(TRN-12)', () => {
  it('확실한 줄이 보이면 그리고, 움직이거나 화면을 벗어나거나 멈추면 지운다', () => {
    const off = O.wireScreenMarks()!;
    const last = () => sent.at(-1);
    rows([row()]);
    expect(last()).toEqual([box]);
    const n = sent.length;
    rows([row()]); // 같은 값은 다시 보내지 않는다
    expect(sent.length).toBe(n);
    rows([], true);
    expect(last()).toEqual([]);
    rows([row()]);
    expect(last()).toEqual([box]);
    S.screenKind.value = 'training-hud';
    expect(last()).toEqual([]);
    S.screenKind.value = 'training-skills';
    expect(last()).toEqual([box]);
    S.pauseLive(true);
    expect(last()).toEqual([]);
    S.pauseLive(false);
    S.stopLive();
    expect(last()).toEqual([]);
    expect(skillRows.value).toBeNull();
    off();
  });

  it('이름이 흐린 줄은 뒤이어 온 힌트 Lv과 비용이 맞으면 그린다(D377)', () => {
    const off = O.wireScreenMarks()!;
    const read = (cost: number) =>
      onSkillRead({
        type: 'training-skill',
        at: 0,
        key: 'k1:0',
        name: '외장 텡크',
        hintLv: 1,
        cost,
        raw: [],
      });
    rows([{ ...row(), name: '외장 텡크' }]);
    expect(sent.at(-1) ?? []).toEqual([]);
    read(100);
    expect(sent.at(-1) ?? []).toEqual([]);
    read(162);
    expect(sent.at(-1)).toEqual([box]);
    // 화면을 다시 들어오면 앞 화면의 비용을 쓰지 않는다
    onScreen('training-skills');
    rows([{ ...row(), name: '외장 텡크' }]);
    expect(sent.at(-1)).toEqual([]);
    off();
  });

  it('다른 우마무스메의 스킬 화면으로 밝혀지면 지운다(D375)', async () => {
    const { otherRunner } = await import('./skill-owner.ts');
    const off = O.wireScreenMarks()!;
    rows([row()]);
    expect(sent.at(-1)).toEqual([box]);
    otherRunner.value = true;
    expect(sent.at(-1)).toEqual([]);
    otherRunner.value = false;
    expect(sent.at(-1)).toEqual([box]);
    off();
  });

  it('멈춘 사이 화면이 바뀌어도, 다시 시작하자마자 옛 자리에 그리지 않는다', () => {
    const off = O.wireScreenMarks()!;
    rows([row()]);
    S.pauseLive(true);
    rows([row()]); // 멈추기 직전에 읽던 프레임이 늦게 옴
    S.pauseLive(false);
    expect(sent.at(-1)).toEqual([]);
    onScreen('training-skills'); // 다시 시작한 첫 프레임의 화면 사건
    rows([row()]);
    expect(sent.at(-1)).toEqual([box]);
    // 이미 인식 중인데 다시 시작을 또 눌러도 지워지지 않는다
    S.pauseLive(false);
    expect(sent.at(-1)).toEqual([box]);
    off();
  });

  it('설정에서 끄면 지우고, 끈 동안에는 그리지도 이어 보지도 않는다', async () => {
    const { appSettings } = await import('@uma/feature-shell/selectors');
    const settings = appSettings as unknown as { value: { skillOutlines: boolean } };
    const off = O.wireScreenMarks()!;
    rows([row()]);
    settings.value = { ...settings.value, skillOutlines: false };
    expect(sent.at(-1)).toEqual([]);
    rows([], true);
    const pass = vi.fn();
    keepWatching({ passSimilar: pass });
    expect(pass).not.toHaveBeenCalled();
    rows([row()]);
    expect(sent.at(-1)).toEqual([]);
    settings.value = { ...settings.value, skillOutlines: true };
    expect(sent.at(-1)).toEqual([box]);
    off();
  });

  it('인식이 오류로 끝나면 지운다', () => {
    const off = O.wireScreenMarks()!;
    rows([row()]);
    S.ended.value = 'error';
    expect(sent.at(-1)).toEqual([]);
    S.ended.value = null;
    off();
  });

  it('그리기나 지우기에 실패하면 간격을 늘려 다시 보내고, 새 목록이 오면 그것만 보낸다', async () => {
    vi.useFakeTimers();
    const off = O.wireScreenMarks()!;
    works = false;
    rows([row()]);
    const n = sent.length - 1;
    await vi.advanceTimersByTimeAsync(600);
    expect(sent.slice(n)).toEqual([[box], [box]]);
    rows([], true);
    works = true;
    await vi.advanceTimersByTimeAsync(10_000);
    // 지우기도 처음에는 실패해 한 번 더 보냈고, 옛 테두리는 다시 보내지 않는다
    expect(sent.slice(n)).toEqual([[box], [box], [], []]);
    works = false;
    rows([row()]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent.slice(n + 4)).toHaveLength(5); // 처음 1번 + 다시 4번
    works = true;
    off();
    vi.useRealTimers();
  });

  it('네이티브가 스스로 지웠다가 다시 그릴 수 있게 되면 같은 목록이어도 다시 보낸다(D67)', async () => {
    vi.useFakeTimers();
    const off = O.wireScreenMarks()!;
    const tell = () => lost.forEach((cb) => cb());
    tell(); // 그릴 것이 없으면 보내지 않는다
    const n = sent.length;
    rows([row()]);
    tell();
    expect(sent.slice(n)).toEqual([[box], [box]]);
    // 실패해 다시 보내는 중이었으면 처음부터 한 줄로만 다시 보낸다
    works = false;
    rows([], true);
    rows([row()]);
    await vi.advanceTimersByTimeAsync(400);
    const k = sent.length;
    tell();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent.slice(k)).toEqual(Array(5).fill([box]));
    works = true;
    off();
    expect(lost.size).toBe(0);
    vi.useRealTimers();
  });

  it('지우기에 실패해 다시 보내는 중이면 다시 그릴 수 있다는 알림이 와도 이어서 지운다', async () => {
    vi.useFakeTimers();
    const off = O.wireScreenMarks()!;
    rows([row()]);
    works = false;
    rows([], true);
    const n = sent.length;
    lost.forEach((cb) => cb());
    works = true;
    await vi.advanceTimersByTimeAsync(600);
    expect(sent.slice(n)).toEqual([[]]);
    off();
    vi.useRealTimers();
  });

  it('연결을 끊으면 남은 테두리를 지운다', () => {
    const off = O.wireScreenMarks()!;
    rows([row()]);
    off();
    expect(sent.at(-1)).toEqual([]);
  });
});

describe('멈춘 화면을 이어서 보기', () => {
  const asked: number[] = [];
  const source = { passSimilar: (ms: number) => void asked.push(ms) };
  /** 프레임 n장을 처리한다 */
  const frames = (n: number) => {
    asked.length = 0;
    for (let i = 0; i < n; i++) keepWatching(source);
    return asked.length;
  };
  beforeEach(() => watchRows(true));

  it('들어올 때 한 번 부탁하고, 멈춘 채 읽는 동안에는 더 부탁하지 않는다', () => {
    rows([row(false)]);
    expect(frames(10)).toBe(1);
    expect(asked).toEqual([3000]);
    rows([row()]);
    expect(frames(10)).toBe(0);
  });

  it('움직이는 내내 부탁하고, 멈추면 한 번 더 부탁한다', () => {
    frames(1);
    rows([], true); // 움직임 사건은 스크롤 한 번에 하나만 온다
    expect(frames(20)).toBe(20);
    rows([row(false)]);
    expect(frames(20)).toBe(1);
  });

  it('움직임으로만 보이는 화면에서 끝없이 부탁하지 않는다', () => {
    rows([], true);
    expect(frames(500)).toBe(60);
  });

  it('스킬 화면이 아니거나, 껐거나, 소스가 지원하지 않으면 부탁하지 않는다', () => {
    rows([], true);
    expect(() => keepWatching({})).not.toThrow();
    watchRows(false);
    expect(frames(3)).toBe(0);
    watchRows(true);
    onScreen('training-hud');
    expect(frames(3)).toBe(0);
  });
});
