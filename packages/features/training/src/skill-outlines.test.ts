import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrainingSkillRow } from '@uma/schema/capture';
import type { Frame, FrameSource } from '@uma/capture';
import type { Platform } from '@uma/platform';
import { createSampler, defaultSignature } from '@uma/capture';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import type * as StateNs from './state.ts';
import type * as OutlinesNs from './skill-outlines.ts';
import { onScreen, onSkillRows, rowsSignature, skillRows, watchRows } from './skill-rows.ts';

vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  const { buildSkillDictionary } = await import('@uma/domain/training');
  return {
    catalog: signal(null),
    skills: signal(buildSkillDictionary([{ id: '200762', name: '외장 탱크', cost: 180 }])),
    skillNames: signal([]),
    deckEvents: signal(null),
    scenarios: signal([]),
    titleLookup: signal(null),
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    loadTitleLookup: () => {},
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

/** 줄이 없을 때 그대로 돌려주는지 볼 서명 */
const sig = new Uint8Array([100, 101]);
const sent: unknown[] = [];
let works = true;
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
      },
    } as unknown as Platform,
  });
  const feature = (await import('./index.ts')).default;
  await storage.register(feature.storage!);
  S = await import('./state.ts');
  O = await import('./skill-outlines.ts');
});
beforeEach(() => {
  S.live.value = {
    source: {},
    pipeline: { stop() {}, pause() {}, resume() {} },
    conn: 'c',
  } as never;
  S.paused.value = false;
  S.screenKind.value = 'training-skills';
  onScreen('training-skills');
});

describe('목표 스킬 테두리 보내기(TRN-12)', () => {
  it('확실한 줄이 보이면 그리고, 움직이거나 화면을 벗어나거나 멈추면 지운다', () => {
    const off = O.wireSkillOutlines()!;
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

  it('멈춘 사이 화면이 바뀌어도, 다시 시작하자마자 옛 자리에 그리지 않는다', () => {
    const off = O.wireSkillOutlines()!;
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
    const off = O.wireSkillOutlines()!;
    rows([row()]);
    settings.value = { ...settings.value, skillOutlines: false };
    expect(sent.at(-1)).toEqual([]);
    rows([], true);
    expect(rowsSignature(sig)).toBe(sig);
    rows([row()]);
    expect(sent.at(-1)).toEqual([]);
    settings.value = { ...settings.value, skillOutlines: true };
    expect(sent.at(-1)).toEqual([box]);
    off();
  });

  it('인식이 오류로 끝나면 지운다', () => {
    const off = O.wireSkillOutlines()!;
    rows([row()]);
    S.ended.value = 'error';
    expect(sent.at(-1)).toEqual([]);
    S.ended.value = null;
    off();
  });

  it('그리기나 지우기에 실패하면 간격을 늘려 다시 보내고, 새 목록이 오면 그것만 보낸다', async () => {
    vi.useFakeTimers();
    const off = O.wireSkillOutlines()!;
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

  it('연결을 끊으면 남은 테두리를 지운다', () => {
    const off = O.wireSkillOutlines()!;
    rows([row()]);
    off();
    expect(sent.at(-1)).toEqual([]);
  });
});

describe('멈춘 화면을 이어서 보기', () => {
  beforeEach(() => watchRows(true));
  const frames = (n: number): FrameSource =>
    ({
      kind: 'images',
      label: '',
      stop() {},
      async *frames() {
        for (let i = 0; i < n; i++)
          yield {
            index: i,
            at: i * 500,
            width: 16,
            height: 16,
            pixels: { width: 16, height: 16, data: new Uint8ClampedArray(16 * 16 * 4) },
          } as Frame;
      },
    }) as FrameSource;
  const passed = async (n: number, onFrame: (i: number) => void) => {
    const at: number[] = [];
    const sampler = createSampler(frames(n), {
      fps: 2,
      signature: (f) => rowsSignature(defaultSignature(f)),
    });
    for await (const f of sampler.frames()) {
      at.push(f.index);
      onFrame(at.length);
    }
    return at;
  };

  it('움직임이 끝난 다음 프레임을 2초 기다리지 않고 본다. 이름이 확실해지면 다시 건너뛴다', async () => {
    rows([], true);
    const at = await passed(8, (n) => rows([row(n >= 2)]));
    expect(at.slice(0, 2)).toEqual([0, 1]);
    // 확실해진 뒤에는 비슷한 프레임을 2초(4장)마다 하나만
    expect(at.length).toBeLessThanOrEqual(4);
  });

  it('스크롤이 길어도 멈춘 순간을 바로 본다', async () => {
    rows([], true);
    const at = await passed(12, (n) => (n > 8 ? rows([row(n > 9)]) : undefined));
    expect(at.slice(0, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('끝내 못 읽는 줄이 있어도 계속 돌지 않는다', async () => {
    rows([], true);
    const at = await passed(40, () => rows([row(false)]));
    expect(at.length).toBeLessThan(20);
  });

  it('테두리를 그린 동안에는 작은 변화도 놓치지 않는다', () => {
    rows([row()]);
    expect([...rowsSignature(sig)!]).toEqual([300 % 256, 303 % 256]);
    rows([], true);
    rows([]);
    expect(rowsSignature(sig)).toBe(sig);
  });

  it('스킬 화면이 아니면 끼어들지 않는다', () => {
    onScreen('training-hud');
    expect(rowsSignature(sig)).toBe(sig);
  });
});
