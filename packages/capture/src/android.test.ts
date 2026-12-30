import { describe, expect, it, vi } from 'vitest';
import { bytesToBase64 } from '@uma/core';
import type { RgbaPixels } from '@uma/schema/capture';
import { resolveProfile, selectProfile } from '@uma/vision';
import {
  androidFrameSource,
  normalizeRect,
  type AndroidEncodedFrame,
  type AndroidFramePort,
} from './android.ts';
import { loadPhoneProfiles, loadScreenProfiles, mergeProfiles } from './profiles.ts';

const px = (w: number, h: number): RgbaPixels => ({
  width: w,
  height: h,
  data: new Uint8Array(w * h * 4),
});

/** 정해진 순서로 프레임(또는 시간 초과 null)을 내는 가짜 네이티브 다리 */
function fakePort(script: (AndroidEncodedFrame | null | 'end' | 'throw')[]) {
  let endCb: ((r: 'stopped' | 'ended' | 'error') => void) | null = null;
  const calls: number[] = [];
  const port: AndroidFramePort & { stopped: number } = {
    stopped: 0,
    async nextFrame({ afterSeq }) {
      calls.push(afterSeq);
      const step = script.shift();
      if (step === undefined || step === 'end') {
        endCb?.('ended');
        return null;
      }
      if (step === 'throw') throw new Error('bridge');
      return step;
    },
    stop() {
      port.stopped++;
    },
    onEnded(cb) {
      endCb = cb;
      return () => (endCb = null);
    },
  };
  return { port, calls };
}

const frame = (seq: number, at: number): AndroidEncodedFrame => ({
  seq,
  at,
  width: 36,
  height: 78,
  mime: 'image/png',
  data: bytesToBase64(new Uint8Array([seq])),
});

describe('androidFrameSource', () => {
  it('passSimilar: 네이티브로 넘기고, 지원하지 않거나 실패하거나 끝난 뒤에는 조용히 넘어간다', async () => {
    const { port } = fakePort([]);
    const passSimilar = vi.fn(async (_ms: number) => {});
    const src = androidFrameSource({ ...port, passSimilar });
    src.passSimilar!(1500);
    expect(passSimilar).toHaveBeenCalledWith(1500);
    src.stop();
    src.passSimilar!(1500);
    expect(passSimilar).toHaveBeenCalledTimes(1);
    expect(() => androidFrameSource(fakePort([]).port).passSimilar!(1000)).not.toThrow();
    const failing = androidFrameSource({
      ...fakePort([]).port,
      passSimilar: () => Promise.reject(new Error('bridge')),
    });
    expect(() => failing.passSimilar!(1000)).not.toThrow();
  });

  it('새 프레임만 차례로 내고, 시간 초과(null)·같은 순번은 건너뛴다', async () => {
    const { port, calls } = fakePort([frame(1, 0), null, frame(1, 0), frame(3, 900), 'end']);
    const decoded: number[] = [];
    const src = androidFrameSource(port, {
      decode: async (bytes) => {
        decoded.push(bytes[0]!);
        return px(36, 78);
      },
    });
    const ended = vi.fn();
    src.onEnded!(ended);
    const out = [];
    for await (const f of src.frames()) out.push(f);
    expect(src.kind).toBe('android');
    expect(out.map((f) => [f.index, f.at])).toEqual([
      [0, 0],
      [1, 900],
    ]);
    expect(out[0]!.height).toBe(78);
    expect(decoded).toEqual([1, 3]);
    // 직전에 받은 순번을 넘겨 그 뒤 프레임만 요청한다
    expect(calls).toEqual([0, 1, 1, 1, 3]);
    expect(ended).toHaveBeenCalledWith('ended');
  });

  it('네이티브가 잘라 낸 게임 영역을 gameArea()로 보인다(자르지 않았으면 전체)', async () => {
    const { port } = fakePort([
      frame(1, 0),
      {
        ...frame(2, 500),
        width: 720,
        height: 1560,
        area: { x: 0, y: 40, width: 720, height: 1560 },
        fullWidth: 720,
        fullHeight: 1680,
      },
      'end',
    ]);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    expect(src.gameArea()).toBeNull();
    const areas = [];
    for await (const _ of src.frames()) areas.push(src.gameArea());
    expect(areas).toEqual([
      { x: 0, y: 0, width: 36, height: 78, fullWidth: 36, fullHeight: 78, seq: 1, received: 1 },
      {
        x: 0,
        y: 40,
        width: 720,
        height: 1560,
        fullWidth: 720,
        fullHeight: 1680,
        seq: 2,
        received: 2,
      },
    ]);
  });

  it('영역 후보(넓은 화면 가운데 기둥)를 프레임 정규화 좌표로 보인다', async () => {
    const { port } = fakePort([
      {
        ...frame(1, 0),
        width: 1154,
        height: 1280,
        candidates: [{ x: 217, y: 0, width: 720, height: 1280 }],
      },
      'end',
    ]);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    expect(src.areaCandidates()).toEqual([]);
    const seen = [];
    for await (const _ of src.frames()) seen.push(src.areaCandidates());
    expect(seen[0]![0]![0]).toBeCloseTo(217 / 1154);
    expect(seen[0]![0]!.slice(1)).toEqual([0, 720 / 1154, 1]);
    expect(normalizeRect({ x: -5, y: 0, width: 2000, height: 10 }, 1000, 100)).toEqual([
      0, 0, 1, 0.1,
    ]);
  });

  it('안전 영역 후보(상태 표시줄 아래)와 보류 수를 넘긴다', async () => {
    const { port } = fakePort([
      {
        ...frame(1, 0),
        width: 720,
        height: 1680,
        candidates: [{ x: 0, y: 67, width: 720, height: 1613 }],
        held: 2,
      },
      'end',
    ]);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    const seen = [];
    for await (const _ of src.frames()) seen.push({ c: src.areaCandidates(), g: src.gameArea() });
    const [x, y, w, h] = seen[0]!.c[0]!;
    expect([x, w]).toEqual([0, 1]);
    expect(y).toBeCloseTo(67 / 1680);
    expect(h).toBeCloseTo(1613 / 1680);
    expect(seen[0]!.g?.held).toBe(2);
  });

  it('프레임에 찍힌 우리 오버레이 사각형을 occlusions()로 보인다(없으면 빈 배열)', async () => {
    const { port } = fakePort([
      {
        ...frame(1, 0),
        width: 720,
        height: 1148,
        occlusions: [{ x: 360, y: 0, width: 360, height: 574 }],
      },
      { ...frame(2, 400), width: 720, height: 1148 },
      'end',
    ]);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    expect(src.occlusions()).toEqual([]);
    const seen = [];
    for await (const _ of src.frames()) seen.push({ o: src.occlusions(), g: src.gameArea() });
    expect(seen[0]!.o).toEqual([[0.5, 0, 0.5, 0.5]]);
    expect(seen[0]!.g?.occluded).toBe(1);
    expect(seen[1]!.o).toEqual([]);
    expect(seen[1]!.g?.occluded).toBeUndefined();
  });

  it('stop()은 네이티브 세션을 끝내고 반복을 멈춘다', async () => {
    const { port } = fakePort([frame(1, 0), frame(2, 400), frame(3, 800)]);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    const ended = vi.fn();
    src.onEnded!(ended);
    const seen: number[] = [];
    for await (const f of src.frames()) {
      seen.push(f.index);
      if (f.index === 1) src.stop();
    }
    expect(seen).toEqual([0, 1]);
    expect(port.stopped).toBe(1);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(ended).toHaveBeenCalledWith('stopped');
    src.stop();
    expect(port.stopped).toBe(1);
  });

  it('구독하기 전에 끝난 소스도 구독하면 끝났다고 알린다(D87)', async () => {
    const { port } = fakePort(['end']);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    for await (const _ of src.frames());
    const late = vi.fn();
    src.onEnded!(late);
    const gone = vi.fn();
    src.onEnded!(gone)();
    await Promise.resolve();
    expect(late).toHaveBeenCalledExactlyOnceWith('ended');
    expect(gone).not.toHaveBeenCalled();
  });

  it('다리 오류는 error로 끝나고, 깨진 그림은 건너뛴다', async () => {
    const { port } = fakePort([frame(1, 0), frame(2, 300), 'throw']);
    let n = 0;
    const src = androidFrameSource(port, {
      decode: async () => {
        if (n++ === 0) throw new Error('bad jpeg');
        return px(4, 8);
      },
    });
    const ended = vi.fn();
    src.onEnded!(ended);
    const out = [];
    for await (const f of src.frames()) out.push(f.at);
    expect(out).toEqual([300]);
    expect(ended).toHaveBeenCalledWith('error');
  });

  it('찍을 때 우리 앱이 앞에 있었는지를 프레임에 싣는다. 알려 주지 않으면 넣지 않는다', async () => {
    const { port } = fakePort([
      { ...frame(1, 0), appInFront: true },
      { ...frame(2, 1), appInFront: false },
      frame(3, 2),
      'end',
    ]);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    const out = [];
    for await (const f of src.frames()) out.push('appInFront' in f ? f.appInFront : 'none');
    expect(out).toEqual([true, false, 'none']);
  });

  it('base64가 깨진 프레임도 건너뛴다(1-B6)', async () => {
    const { port } = fakePort([{ ...frame(1, 0), data: '%%%' }, frame(2, 300), 'end']);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    const ended = vi.fn();
    src.onEnded!(ended);
    const out = [];
    for await (const f of src.frames()) out.push(f.at);
    expect(out).toEqual([300]);
    expect(ended).toHaveBeenCalledExactlyOnceWith('ended');
  });
});

describe('폰 화면 프로필(추정치)', () => {
  const all = loadScreenProfiles();
  const pick = (w: number, h: number) => selectProfile(all, w, h)?.id ?? null;
  const kindsOf = (id: string) => all.find((p) => p.id === id)!.screens.map((s) => s.kind);
  const TRAINING = [
    'training-hud',
    'training-hint',
    'training-event',
    'training-skills',
    'training-start',
  ];

  it('기본 프로필에 합쳐지고, 폰 해상도마다 가장 가까운 비율 프로필을 고른다', () => {
    expect(loadPhoneProfiles().map((p) => p.id)).toEqual([
      'portrait-tall',
      'phone-18x9',
      'phone-20x9',
      'phone-21x9',
    ]);
    expect(pick(1080, 1920)).toBe('portrait-9x16');
    expect(pick(1080, 2160)).toBe('phone-18x9');
    expect(pick(1080, 2340)).toBe('portrait-tall');
    expect(pick(1080, 2400)).toBe('phone-20x9');
    expect(pick(1080, 2520)).toBe('phone-21x9');
    // 축소 프레임(720폭)도 비율이 같으면 같은 프로필
    expect(pick(720, 1600)).toBe('phone-20x9');
    // 실기기(2026-12-11): 축소 프레임 720×1680 = 21:9
    expect(pick(720, 1680)).toBe('phone-21x9');
  });

  it('폰 프로필마다 보유·인자 화면과 육성 화면(training-*)이 모두 있다', () => {
    // 보유·인자 화면은 기준점 모델(9:16 기준을 그 비율로 옮김)에서 오고, 폰 프로필 화면은 예외로 앞에 선다(T04)
    const OWN = [
      'owned-cards',
      'support-list',
      'support-detail',
      'factor-detail',
      'skill-purchase',
    ];
    for (const [w, h] of [
      [1080, 2340],
      [1080, 2160],
      [1080, 2400],
      [1080, 2520],
    ] as const) {
      const kinds = resolveProfile(all, w, h)!.screens.map((s) => s.kind);
      expect(kinds).toEqual(expect.arrayContaining([...OWN, ...TRAINING]));
    }
    for (const id of ['phone-18x9', 'phone-20x9', 'phone-21x9']) {
      expect(kindsOf(id)).toEqual(expect.arrayContaining(TRAINING));
      expect(new Set(kindsOf(id)).size).toBe(kindsOf(id).length);
    }
    // 육성 HUD 영역 이름은 PC와 같다(인식기가 같은 이름으로 읽는다). 목표 칸은 추정 프로필에 두지 않는다: 없으면 모름이다
    const regions = (id: string) =>
      Object.keys(
        all.find((p) => p.id === id)!.screens.find((s) => s.kind === 'training-hud')!.regions!,
      );
    expect(regions('phone-20x9')).toEqual(regions('portrait-9x16').filter((n) => n !== 'goal'));
  });

  it('mergeProfiles: 같은 id는 없는 화면 종류만 더하고 기존 화면을 덮어쓰지 않는다', () => {
    const base = loadScreenProfiles().filter((p) => p.id === 'portrait-9x16');
    const extra = [
      {
        ...base[0]!,
        screens: [
          { ...base[0]!.screens[0]!, list: [0, 0, 1, 1] as [number, number, number, number] },
        ],
      },
    ];
    const merged = mergeProfiles(base, extra);
    expect(merged[0]!.screens).toHaveLength(base[0]!.screens.length);
    expect(merged[0]!.screens[0]!.list).toEqual(base[0]!.screens[0]!.list);
  });
});
