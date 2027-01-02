import { describe, expect, it, vi } from 'vitest';
import type { Frame, RecognitionEvent, ScreenLayout, FrameSource } from '@uma/schema/capture';
import type {
  CandidateGroup,
  FactorCardHit,
  FrameInfo,
  LimitBreakRead,
  OcrEngine,
} from '@uma/vision';
import { arraySource, videoFileSource } from './sources.ts';
import { createSampler, rgbaSignature, signatureDistance } from './sampler.ts';
import { loadScreenProfiles } from './profiles.ts';
import {
  createRecognizerRegistry,
  type AnalyzedFrame,
  type FrameAnalyzerPort,
  type RecognizerContext,
} from './registry.ts';
import { createCapturePipeline, type CapturePipeline } from './pipeline.ts';
import { addRange, subtractRanges } from './recognizers/ranges.ts';
import { ownershipRecognizer } from './recognizers/ownership.ts';
import { CARD_FULL_INLIERS, matchScore } from './recognizers/candidates.ts';
import {
  cleanOcrText,
  createNameDictionary,
  editDistance,
  factorRecognizer,
  factorResultRecognizer,
  ROW_PITCH,
} from './recognizers/factor.ts';
import { registerDefaultRecognizers } from './index.ts';

const solid = (v: number, w = 32, h = 32) => {
  const data = new Uint8ClampedArray(w * h * 4).fill(v);
  return { width: w, height: h, data };
};

describe('sampler', () => {
  it('fps를 넘는 프레임과 비슷한 프레임을 건너뛰고 닫는다', async () => {
    // 30fps 소스 2초 → 3fps면 약 6장, 그중 같은 그림이 이어지면 건너뜀
    const frames = Array.from({ length: 60 }, (_, i) => solid(i < 30 ? 10 : 200));
    const s = createSampler(arraySource(frames, { intervalMs: 1000 / 30 }), {
      fps: 3,
      keepAliveMs: 10_000,
    });
    const out: Frame[] = [];
    for await (const f of s.frames()) out.push(f);
    expect(out.map((f) => f.index)).toEqual([0, 30]);
    expect(s.stats).toMatchObject({ seen: 60, passed: 2 });
    expect(s.stats.skippedRate + s.stats.skippedSimilar).toBe(58);
  });
  it('skipSimilar=false면 시간 간격만 본다, keepAlive가 지나면 같은 그림도 통과', async () => {
    const frames = Array.from({ length: 12 }, () => solid(50));
    const a = createSampler(arraySource(frames, { intervalMs: 250 }), {
      fps: 2,
      skipSimilar: false,
    });
    const got: number[] = [];
    for await (const f of a.frames()) got.push(f.index);
    expect(got).toEqual([0, 2, 4, 6, 8, 10]);
    const b = createSampler(arraySource(frames, { intervalMs: 250 }), {
      fps: 2,
      keepAliveMs: 1000,
    });
    const got2: number[] = [];
    for await (const f of b.frames()) got2.push(f.index);
    expect(got2).toEqual([0, 4, 8]);
  });
  it('skipSimilar가 함수면 프레임마다 물어, 필요한 동안만 비슷한 프레임도 보낸다', async () => {
    const frames = Array.from({ length: 9 }, () => solid(50));
    let skip = true;
    const s = createSampler(arraySource(frames, { intervalMs: 500 }), {
      fps: 2,
      keepAliveMs: 60_000,
      skipSimilar: () => skip,
    });
    const got: number[] = [];
    for await (const f of s.frames()) {
      got.push(f.index);
      skip = got.length > 3;
    }
    // 0번을 받은 뒤 거르지 않다가, 네 장째부터 다시 거른다(기준을 새로 잡는 한 장은 보낸다)
    expect(got).toEqual([0, 1, 2, 3, 4]);
  });
  it('서명 거리', () => {
    expect(signatureDistance(rgbaSignature(solid(10)), rgbaSignature(solid(10)))).toBe(0);
    expect(signatureDistance(rgbaSignature(solid(10)), rgbaSignature(solid(30)))).toBe(20);
  });
});

describe('profiles', () => {
  it('기본 프로필을 검증해 읽고, 틀린 형식은 거부한다', () => {
    const p = loadScreenProfiles();
    expect(p.map((x) => x.id)).toEqual([
      'portrait-9x16',
      'portrait-tall',
      'phone-18x9',
      'phone-20x9',
      'phone-21x9',
    ]);
    expect(p[0]!.screens.map((s) => s.kind)).toContain('factor-detail');
    expect(() => loadScreenProfiles({ schemaVersion: 1, profiles: [] })).toThrow();
  });
});

describe('ranges', () => {
  it('합치기·빼기', () => {
    expect(addRange([[0, 10]], [5, 20])).toEqual([[0, 20]]);
    expect(addRange([[0, 10]], [30, 40])).toEqual([
      [0, 10],
      [30, 40],
    ]);
    expect(
      subtractRanges(
        [0, 100],
        [
          [20, 30],
          [50, 200],
        ],
      ),
    ).toEqual([
      [0, 20],
      [30, 50],
    ]);
    expect(subtractRanges([0, 10], [])).toEqual([[0, 10]]);
  });
});

describe('name dictionary', () => {
  const dict = createNameDictionary([
    '스피드',
    '스태미나',
    '파워',
    '근성',
    '지능',
    '코너 회복○',
    '직선 가속',
  ]);
  it('OCR 오타를 가장 가까운 이름으로 고친다', () => {
    expect(dict.correct('스피드')).toEqual({ name: '스피드', similarity: 1, ambiguous: false });
    const sym = createNameDictionary([
      '장거리 코너○',
      '장거리 코너◎',
      '장거리 코너×',
      '장거리 직선',
    ]);
    expect(sym.correct('장거리 코너(')?.name).toBe('장거리 코너○');
    expect(sym.correct('장거리 코너()')?.name).toBe('장거리 코너○');
    expect(sym.correct('장거리 코너0@')?.name).toBe('장거리 코너◎');
    expect(sym.correct('장거리 코너x')?.name).toBe('장거리 코너×');
    expect(sym.correct('장거리 코너')).toMatchObject({ ambiguous: true });
    expect(dict.correct('코너 회복0')?.name).toBe('코너 회복○');
    expect(dict.correct('직선가솟')?.name).toBe('직선 가속');
    expect(dict.correct('전혀다른말')).toBeNull();
    expect(dict.correct('a')).toBeNull();
  });
  it('괄호·X로 끝나는 진짜 이름은 끝 기호 보정 없이 원문으로 맞춘다(트릭(앞)·플랜 X 등)', () => {
    const d = createNameDictionary([
      '트릭(앞)',
      '트릭(뒤)',
      '플랜 X',
      '액셀X',
      '코너 회복○',
      '장거리 코너○',
      '장거리 코너×',
    ]);
    for (const n of ['트릭(앞)', '트릭(뒤)', '플랜 X', '액셀X'])
      expect(d.correct(n)).toEqual({ name: n, similarity: 1, ambiguous: false });
    // 원문이 정확히 맞지 않으면 예전처럼 끝 기호를 고친다
    expect(d.correct('코너 회복0')?.name).toBe('코너 회복○');
    expect(d.correct('장거리 코너x')?.name).toBe('장거리 코너×');
    // 오타가 섞여도 원문 쪽이 더 가까우면 원문을 따른다
    expect(d.correct('트릭(압)')?.name).toBe('트릭(앞)');
  });
  it('편집 거리·정리', () => {
    expect(editDistance('abc', 'abd')).toBe(1);
    expect(editDistance('', 'ab')).toBe(2);
    expect(cleanOcrText(' 스피드 |\n')).toBe('스피드');
  });
});

// ── 가짜 분석기: 긴 목록 위에서 창이 움직이는 것처럼 ────────────────────────────

interface FakeItem {
  id: string;
  /** 목록 좌표 중심 */
  x: number;
  y: number;
  lb?: 0 | 1 | 2 | 3 | 4;
  /** 대조할 때마다 차례로 쓰는 inlier(없으면 30, 끝나면 마지막 값) */
  counts?: number[];
}

const ownedLayout: ScreenLayout = {
  kind: 'owned-cards',
  probes: [{ at: [0, 0, 1, 0.1], tolerance: 36 }],
  list: [0, 0.1, 1, 0.8],
  tile: { width: 0.2, aspect: 1 },
};
const supportLayout: ScreenLayout = {
  ...ownedLayout,
  kind: 'support-list',
  limitBreak: {
    first: [0.2, 1.05],
    step: 0.2,
    radius: 0.03,
    count: 4,
    lit: [[250, 200, 50]],
    unlit: [[150, 150, 160]],
    tolerance: 50,
  },
};

/** 프레임마다 { offset, kind }를 주면 그 창에 보이는 항목만 대조 결과로 돌려준다 */
function fakeAnalyzer(
  items: FakeItem[],
  script: {
    offset: number;
    kind?: FrameInfo['kind'];
    scrollOk?: boolean;
    /** 스크롤 추정을 이 값으로 속인다(실기기 dy=0 재현) */
    fakeDy?: number;
    occlusions?: { x: number; y: number; width: number; height: number }[];
    /** 불투명한 창: 가린 카드는 대조 결과에 없다 */
    opaque?: boolean;
  }[],
) {
  const W = 500;
  const H = 1000;
  const list = { x: 0, y: 100, width: 500, height: 800 };
  let prevOffset: number | null = null;
  let prevKind: string | null = null;
  const matched: { lo: number; hi: number }[] = [];
  const calls = new Map<string, number>();
  const countOf = (it: FakeItem) => {
    const k = calls.get(it.id) ?? 0;
    calls.set(it.id, k + 1);
    return it.counts ? it.counts[Math.min(k, it.counts.length - 1)]! : 30;
  };
  const port: FrameAnalyzerPort & { matched: typeof matched } = {
    matched,
    async ingest(frame) {
      const s = script[frame.index]!;
      const kind = s.kind ?? 'owned-cards';
      const layout =
        kind === 'support-list' ? supportLayout : kind === 'owned-cards' ? ownedLayout : null;
      const scroll =
        prevOffset === null || prevKind !== kind
          ? null
          : {
              dy: s.fakeDy ?? s.offset - prevOffset,
              ok: s.scrollOk ?? true,
              error: s.scrollOk === false ? 40 : 3,
            };
      prevOffset = s.offset;
      prevKind = kind;
      return {
        id: frame.index + 1,
        width: W,
        height: H,
        area: { x: 0, y: 0, width: W, height: H },
        profileId: 'p',
        kind,
        layout,
        list: layout ? list : null,
        scroll,
        ...(s.occlusions ? { occlusions: s.occlusions } : {}),
      };
    },
    async match(id, rect): Promise<CandidateGroup[]> {
      const { offset: off, occlusions = [], opaque } = script[id - 1]!;
      const under = (x: number, y: number) =>
        !!opaque &&
        occlusions.some(
          (o) => x + 30 > o.x && x - 30 < o.x + o.width && y + 30 > o.y && y - 30 < o.y + o.height,
        );
      const lo = rect.y - list.y + off;
      const hi = lo + rect.height;
      matched.push({ lo, hi });
      const half = 50;
      return items
        .filter((it) => it.y - half >= lo && it.y + half <= hi)
        .filter((it) => !under(it.x, it.y - off + list.y))
        .map((it) => {
          const y = it.y - off + list.y;
          return {
            x: it.x,
            y,
            hits: [
              { id: it.id, count: countOf(it), ratio: 0.5, x: it.x, y },
              { id: `${it.id}-alt`, count: 9, ratio: 0.4, x: it.x, y },
            ],
          };
        });
    },
    async limitBreaks(id, arts): Promise<LimitBreakRead[]> {
      const off = script[id - 1]!.offset;
      return arts.map((a) => {
        const cy = a.y + a.height / 2 - list.y + off;
        const it = items.find(
          (x) => Math.abs(x.y - cy) < 20 && Math.abs(x.x - (a.x + a.width / 2)) < 20,
        );
        return { value: it?.lb ?? null, marks: [] };
      });
    },
    async factorCards() {
      return [];
    },
    async factorNames() {
      return [];
    },
    async crop(id) {
      // 목록 그림 서명용: 화면 위치(offset)마다 다른 밝기
      const v = (script[id - 1]!.offset * 7) % 250;
      return { width: 8, height: 24, data: new Uint8ClampedArray(8 * 24 * 4).fill(v) };
    },
    release() {},
    reset() {
      prevOffset = null;
      prevKind = null;
    },
  };
  return port;
}

const grid = (n: number, cols = 4): FakeItem[] =>
  Array.from({ length: n }, (_, k) => ({
    id: `c${k}`,
    x: 60 + (k % cols) * 120,
    y: 70 + Math.floor(k / cols) * 140,
    lb: (k % 5) as 0 | 1 | 2 | 3 | 4,
  }));

async function runFrames(
  r: ReturnType<typeof ownershipRecognizer>,
  port: FrameAnalyzerPort,
  n: number,
) {
  const ctx: RecognizerContext = {
    analyzer: port,
    ocr: null,
    signal: new AbortController().signal,
    options: {},
  };
  const events: RecognitionEvent[] = [];
  let lastKind: string | null = null;
  for (let k = 0; k < n; k++) {
    const info = await port.ingest(
      { index: k, at: k * 333, width: 1, height: 1, pixels: solid(0, 1, 1) },
      { profiles: [] },
    );
    const frame: AnalyzedFrame = {
      index: k,
      at: k * 333,
      info,
      kindChanged: info.kind !== lastKind,
    };
    lastKind = info.kind;
    if (r.kinds.includes(info.kind)) events.push(...(await r.recognize(frame, ctx)));
  }
  return events;
}

const latest = (events: RecognitionEvent[]) => {
  const m = new Map<string, Extract<RecognitionEvent, { type: 'candidate' }>>();
  for (const e of events) if (e.type === 'candidate') m.set(e.key, e);
  return [...m.values()];
};

describe('ownershipRecognizer', () => {
  it('스크롤하며 새로 드러난 부분만 대조하고 같은 카드는 한 번만 낸다', async () => {
    const items = grid(40); // 10줄, 목록 높이 1400
    const offsets = [0, 120, 240, 360, 480, 600, 600, 600];
    const port = fakeAnalyzer(
      items,
      offsets.map((offset) => ({ offset })),
    );
    const ev = await runFrames(ownershipRecognizer('cards'), port, offsets.length);
    const cands = latest(ev);
    expect(cands.map((c) => c.alternatives[0]!.id).sort()).toEqual(items.map((i) => i.id).sort());
    expect(new Set(cands.map((c) => c.key)).size).toBe(40);
    expect(cands[0]!.alternatives.map((a) => a.id)).toEqual(['c0', 'c0-alt']);
    // 보유 말은 28 inlier가 만점
    expect(cands[0]!.alternatives[0]!.score).toBe(matchScore(30, CARD_FULL_INLIERS));
    expect(matchScore(14, CARD_FULL_INLIERS)).toBe(0.5);
    expect(matchScore(20)).toBe(0.5);
    // 멈춘 프레임(600 반복)에서는 대조하지 않는다
    expect(port.matched.length).toBeLessThanOrEqual(6);
    // 대조 영역이 겹치는 양은 타일 한 줄 남짓
    const total = port.matched.reduce((s, m) => s + (m.hi - m.lo), 0);
    expect(total).toBeLessThan(1400 + 800);
  });

  it('점수가 낮은 카드는 멈춘 화면에서 다 보일 때 둘레만 최대 2번 다시 대조해 최대 inlier를 올린다', async () => {
    const items = grid(8).map((it, k) => (k === 5 ? { ...it, counts: [10, 12, 17, 25] } : it));
    const script = [0, 0, 0, 0, 0].map((offset) => ({ offset }));
    const port = fakeAnalyzer(items, script);
    const ev = await runFrames(ownershipRecognizer('cards'), port, script.length);
    const c5 = latest(ev).find((c) => c.alternatives[0]!.id === 'c5')!;
    // 처음 10 → 재대조 12, 17(2번 상한) → 17/28
    expect(c5.alternatives[0]!.score).toBe(matchScore(17, CARD_FULL_INLIERS));
    expect(c5.alternatives[0]!.id).toBe('c5');
    // 점수가 높은 다른 카드는 다시 대조하지 않는다: 첫 대조 1번 + 재대조 2번
    expect(port.matched.length).toBe(3);
  });

  it('가장자리에 걸쳤던 줄이 스크롤로 다 보이면 새 줄 대조 한 번으로 자리까지 고친다(카드마다 다시 대조하지 않음)', async () => {
    // 목록 높이 800, 줄 간격 140: 0에서 6번째 줄(중심 770)은 아래에 걸치고, 60을 내리면 다 보인다
    const port = fakeAnalyzer(grid(28), [
      { offset: 0, kind: 'support-list' },
      { offset: 60, kind: 'support-list' },
    ]);
    // 걸친 카드도 찾게: 대조 범위에 중심이 들면 돌려준다
    const all = port.match;
    port.match = (id, rect, kind) =>
      all(id, { ...rect, y: rect.y - 50, height: rect.height + 100 }, kind);
    await runFrames(ownershipRecognizer('supports'), port, 2);
    expect(port.matched).toHaveLength(2);
  });

  it('자리를 못 고친 가장자리 카드가 여럿이면 한 번에 모아 대조한다', async () => {
    // 6번째 줄(중심 760)이 아래에 걸쳤다가 25를 내리면 다 보인다. 새로 드러난 높이가 적어 새 줄 대조는 하지 않는다
    const items = grid(24).map((it) => ({ ...it, y: it.y - 10 }));
    const port = fakeAnalyzer(items, [
      { offset: 0, kind: 'support-list' },
      { offset: 25, kind: 'support-list' },
    ]);
    const all = port.match;
    port.match = (id, rect, kind) =>
      all(id, { ...rect, y: rect.y - 50, height: rect.height + 100 }, kind);
    await runFrames(ownershipRecognizer('supports'), port, 2);
    expect(port.matched).toHaveLength(2);
  });

  it('낮은 점수 카드가 많아도 한 프레임에 2장까지만 다시 대조한다', async () => {
    const items = grid(8).map((it) => ({ ...it, counts: [10] }));
    const port = fakeAnalyzer(items, [{ offset: 0 }, { offset: 0 }, { offset: 0 }]);
    await runFrames(ownershipRecognizer('cards'), port, 3);
    expect(port.matched).toHaveLength(1 + 2 + 2);
  });

  it('다시 대조하기 전에 새로 찾은 카드를 먼저 낸다', async () => {
    const items = grid(40).map((it) => ({ ...it, counts: [10] }));
    // 멈춤으로 추정했지만 그림이 바뀐 프레임: 새 구간 대조와 낮은 점수 재대조가 한 프레임에 겹친다
    const port = fakeAnalyzer(items, [{ offset: 0 }, { offset: 600, fakeDy: 0 }]);
    const base = ownershipRecognizer('cards');
    const early = new Map<string, number>();
    await runFrames(
      {
        ...base,
        recognize: (f, c) =>
          base.recognize(f, {
            ...c,
            emit: (e) => {
              if (e.type === 'candidate') early.set(e.alternatives[0]!.id, port.matched.length);
            },
          }),
      },
      port,
      2,
    );
    // 첫 프레임 대조 1번 + 새 구간 대조 1번 뒤, 재대조(3번째)보다 먼저
    expect(early.get('c39')).toBe(2);
    expect(port.matched.length).toBeGreaterThan(2);
  });

  it('앱 오버레이에 걸린 카드는 대조·돌파를 읽지 않는다', async () => {
    const items = grid(8);
    // 오른쪽 위 카드(c3: x 420, 목록 y 70 → 프레임 y 170)를 패널이 가린다
    const panel = { x: 380, y: 100, width: 120, height: 150 };
    const script = [{ offset: 0, kind: 'support-list' as const, occlusions: [panel] }];
    const port = fakeAnalyzer(items, script);
    const ev = await runFrames(ownershipRecognizer('supports'), port, script.length);
    const ids = latest(ev).map((c) => c.alternatives[0]!.id);
    expect(ids).not.toContain('c3');
    expect(ids).toContain('c2');
  });

  it('오버레이가 크게 가린 줄은 대조한 것으로 치지 않아, 가림이 걷히면 다시 대조한다', async () => {
    const items = grid(8);
    // 첫 프레임: 둘째 줄(c4~c7, 목록 y 210 → 프레임 y 310)을 패널이 덮는다. 둘째 프레임: 패널을 닫았다
    const panel = { x: 0, y: 250, width: 500, height: 130 };
    const script = [
      { offset: 0, kind: 'support-list' as const, occlusions: [panel] },
      { offset: 0, kind: 'support-list' as const },
    ];
    const port = fakeAnalyzer(items, script);
    const r = ownershipRecognizer('supports');
    const first = await runFrames(r, port, 1);
    expect(latest(first).map((c) => c.alternatives[0]!.id)).not.toContain('c5');
    const both = await runFrames(ownershipRecognizer('supports'), fakeAnalyzer(items, script), 2);
    expect(latest(both).map((c) => c.alternatives[0]!.id)).toContain('c5');
  });

  it('불투명한 창이 줄을 통째로 가려 대조에 아무것도 나오지 않아도, 치우면 그 줄을 다시 대조한다(D313)', async () => {
    const items = grid(16);
    const panel = { x: 0, y: 250, width: 500, height: 130 };
    const covered = {
      offset: 0,
      kind: 'support-list' as const,
      occlusions: [panel],
      opaque: true,
    };
    const script = [covered, covered, covered, { offset: 0, kind: 'support-list' as const }];
    const port = fakeAnalyzer(items, script);
    const r = ownershipRecognizer('supports');
    const first = latest(await runFrames(r, port, 3)).map((c) => c.alternatives[0]!.id);
    expect(first).toContain('c9');
    expect(first).not.toContain('c5');
    // 가려진 동안에는 되풀이해 대조하지 않는다
    expect(port.matched).toHaveLength(1);
    const all = await runFrames(ownershipRecognizer('supports'), fakeAnalyzer(items, script), 4);
    expect(latest(all).map((c) => c.alternatives[0]!.id)).toEqual(
      expect.arrayContaining(items.map((i) => i.id)),
    );
  });

  it('작은 버블은 줄을 막지 않는다: 다시 대조하지 않는다', async () => {
    const bubble = { x: 0, y: 290, width: 40, height: 40 };
    const shot = { offset: 0, kind: 'support-list' as const, occlusions: [bubble], opaque: true };
    const port = fakeAnalyzer(grid(16), [shot, shot, { offset: 0, kind: 'support-list' }]);
    await runFrames(ownershipRecognizer('supports'), port, 3);
    expect(port.matched).toHaveLength(1);
  });

  it('목록 옆에 있는 창은 줄을 막지 않는다: 다시 대조하지 않는다(D435)', async () => {
    // 목록은 x 0~500. 하나는 옆에 떨어져 있고, 하나는 카드의 40%를 가릴 수 없을 만큼만 걸쳤다
    for (const x of [500, 470]) {
      const beside = { x, y: 250, width: 200, height: 400 };
      const shot = { offset: 0, kind: 'support-list' as const, occlusions: [beside], opaque: true };
      const port = fakeAnalyzer(grid(16), [shot, shot, { offset: 0, kind: 'support-list' }]);
      await runFrames(ownershipRecognizer('supports'), port, 3);
      expect(port.matched, `x=${x}`).toHaveLength(1);
    }
  });

  it('스크롤 추정이 0인데 목록 그림이 크게 바뀌면 새 구간으로 보고 보이는 카드를 다시 대조한다', async () => {
    const items = grid(40);
    // 둘째 프레임에서 실제로는 600 내려갔지만 추정은 0(ok)
    const script = [{ offset: 0 }, { offset: 600, fakeDy: 0 }];
    const port = fakeAnalyzer(items, script);
    const ev = await runFrames(ownershipRecognizer('cards'), port, script.length);
    const ids = latest(ev).map((c) => c.alternatives[0]!.id);
    // 600 아래에서 새로 보인 카드(c20: 목록 y 70 + 5×140 = 770)가 잡힌다
    expect(ids).toContain('c20');
  });

  it('추적이 깨지면 다시 대조하지만 id로 중복을 없앤다', async () => {
    const items = grid(24);
    const script = [
      { offset: 0 },
      { offset: 300, scrollOk: false },
      { offset: 0, scrollOk: false },
    ];
    const port = fakeAnalyzer(items, script);
    const ev = await runFrames(ownershipRecognizer('cards'), port, script.length);
    const cands = latest(ev);
    expect(cands).toHaveLength(24);
    expect(cands.find((c) => c.alternatives[0]!.id === 'c0')!.seen).toBe(2);
  });

  it('서포트 돌파를 프레임 다수결로 정한다', async () => {
    const items = grid(8);
    const script = [
      { offset: 0, kind: 'support-list' as const },
      { offset: 0, kind: 'support-list' as const },
      { offset: 10, kind: 'support-list' as const },
    ];
    const port = fakeAnalyzer(items, script);
    const ev = await runFrames(ownershipRecognizer('supports'), port, script.length);
    const cands = latest(ev);
    expect(cands).toHaveLength(8);
    for (const c of cands) {
      const it = items.find((i) => i.id === c.alternatives[0]!.id)!;
      expect(c.limitBreak, c.alternatives[0]!.id).toBe(it.lb);
      expect(c.limitBreakVotes).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('factorRecognizer', () => {
  it('여러 프레임의 OCR을 다수결로 정하고 표가 모이면 더 읽지 않는다', async () => {
    const list = { x: 0, y: 100, width: 600, height: 800 };
    const cards = (off: number): FactorCardHit[] =>
      [
        { col: 0, y: 200, stars: 3 as const, color: 'blue' as const },
        { col: 1, y: 200, stars: 2 as const, color: 'red' as const },
      ].map((c) => ({
        column: c.col,
        name: { x: c.col * 300 + 30, y: c.y - off - 40, width: 250, height: 30 },
        band: { x: c.col * 300, y: c.y - off, width: 300, height: 20 },
        center: { x: c.col * 300 + 150, y: c.y - off },
        stars: c.stars,
        color: c.color,
        whiteText: true,
        background: [0, 0, 0],
      }));
    const offsets = [0, 20, 40, 60, 80];
    let prev: number | null = null;
    const port: FrameAnalyzerPort = {
      async ingest(f) {
        const s = prev === null ? null : { dy: offsets[f.index]! - prev, ok: true, error: 2 };
        prev = offsets[f.index]!;
        return {
          id: f.index + 1,
          width: 600,
          height: 1000,
          area: { x: 0, y: 0, width: 600, height: 1000 },
          profileId: 'p',
          kind: 'factor-detail',
          layout: {
            kind: 'factor-detail',
            probes: [{ at: [0, 0, 1, 1], tolerance: 1 }],
            list: [0, 0.1, 1, 0.8],
            columns: 2,
          },
          list,
          scroll: s,
        };
      },
      match: async () => [],
      limitBreaks: async () => [],
      factorCards: async (id) => cards(offsets[id - 1]!),
      factorNames: async (_id, cs) =>
        cs.map((c) => ({
          width: 1,
          height: 1,
          data: new Uint8ClampedArray([c.name.x > 300 ? 1 : 0, 0, 0, 255]),
        })),
      crop: async () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) }),
      release() {},
      reset() {},
    };
    // 왼쪽 카드는 한 번 틀리게 읽힌다
    const reads: Record<number, string[]> = {
      0: ['스피드', '스피트', '스피드', '스피드'],
      1: ['중거리', '중거리', '중거리'],
    };
    let ocrCalls = 0;
    const ocr: OcrEngine = {
      async recognize(img) {
        ocrCalls++;
        const x = (img as { data: Uint8ClampedArray }).data[0]!;
        const text = reads[x]!.shift() ?? '';
        return { text, lines: [] };
      },
      async dispose() {},
    };
    const r = factorRecognizer();
    const ctx: RecognizerContext = {
      analyzer: port,
      ocr,
      signal: new AbortController().signal,
      options: { factorNames: ['스피드', '중거리', '스태미나'] },
    };
    const events: RecognitionEvent[] = [];
    for (let k = 0; k < offsets.length; k++) {
      const info = await port.ingest(
        { index: k, at: k, width: 1, height: 1, pixels: solid(0, 1, 1) },
        { profiles: [] },
      );
      events.push(...(await r.recognize({ index: k, at: k, info, kindChanged: k === 0 }, ctx)));
    }
    const last = new Map<string, Extract<RecognitionEvent, { type: 'factor' }>>();
    for (const e of events) if (e.type === 'factor') last.set(e.key, e);
    const got = [...last.values()].map((e) => [e.name, e.stars, e.color, e.conflict]);
    expect(got).toEqual([
      ['스피드', 3, 'blue', false],
      ['중거리', 2, 'red', false],
    ]);
    // 카드당 3표(스피트는 사전으로 스피드가 되므로 3번에 끝)
    expect(ocrCalls).toBe(6);
    expect(r.finish?.(99)).toEqual([{ type: 'list-end', at: 99, target: 'factors' }]);

    // 다른 화면에 다녀와 줄이 하나도 안 보이는 구간으로 끝나도, 앞에서 읽은 것이 있으면 끝을 알린다(D434)
    port.factorCards = async () => [];
    const info = await port.ingest(
      { index: 0, at: 9, width: 1, height: 1, pixels: solid(0, 1, 1) },
      { profiles: [] },
    );
    await r.recognize({ index: 9, at: 9, info, kindChanged: true }, ctx);
    expect(r.finish?.(100)).toEqual([{ type: 'list-end', at: 100, target: 'factors' }]);
    const none = factorRecognizer();
    await none.recognize({ index: 9, at: 9, info, kindChanged: true }, ctx);
    expect(none.finish?.(100)).toEqual([]);
  });
});

describe('factorResultRecognizer', () => {
  /** 한 줄에 하나씩인 목록을 오프셋만큼 내려 본다. */
  const read = async (offsets: number[]) => {
    const list = { x: 0, y: 100, width: 600, height: 400 };
    const pitch = list.width * ROW_PITCH;
    const info = (k: number) =>
      ({
        id: k + 1,
        width: 600,
        height: 600,
        area: { x: 0, y: 0, width: 600, height: 600 },
        profileId: 'p',
        kind: 'factor-result',
        layout: { kind: 'factor-result', probes: [], list: [0, 0.1, 1, 0.4], columns: 1 },
        list,
        scroll: k ? { dy: offsets[k]! - offsets[k - 1]!, ok: true, error: 2 } : null,
      }) as unknown as FrameInfo;
    const port = {
      factorCards: async (id: number) =>
        Array.from({ length: 12 }, (_, row) => ({ row, y: 130 + row * pitch - offsets[id - 1]! }))
          .filter(({ y }) => y > list.y && y < list.y + list.height)
          .map(({ row, y }) => ({
            column: 0,
            name: { x: 30, y: y - 30, width: 300, height: 30 },
            band: { x: 0, y, width: 600, height: 20 },
            center: { x: 300, y },
            stars: ((row % 3) + 1) as 1 | 2 | 3,
            color: (['blue', 'red', 'green'] as const)[row] ?? ('white' as const),
            whiteText: true,
            background: [0, 0, 0],
          })),
      // 이름 그림은 늘 같다: 줄은 별로 가른다
      crop: async () => ({
        width: 120,
        height: 20,
        data: Uint8ClampedArray.from({ length: 120 * 20 * 4 }, (_, i) => ((i >> 2) * 37) % 251),
      }),
    } as unknown as FrameAnalyzerPort;
    const ctx: RecognizerContext = {
      analyzer: port,
      ocr: null,
      signal: new AbortController().signal,
      options: {},
    };
    const r = factorResultRecognizer();
    const last = new Map<string, Extract<RecognitionEvent, { type: 'factor' }>>();
    for (let k = 0; k < offsets.length; k++)
      for (const e of await r.recognize(
        { index: k, at: k, info: info(k), kindChanged: k === 0 },
        ctx,
      ))
        if (e.type === 'factor') last.set(e.key, e);
    return { pitch, rows: [...last.values()] };
  };

  it('거꾸로 올려 윗줄이 새로 나와도 줄 번호가 겹치지 않는다(D504)', async () => {
    const pitch = 600 * ROW_PITCH;
    // 아래에서 시작해 처음 본 줄이 화면을 벗어날 때까지 올린다
    const { rows } = await read([5, 4, 3, 2, 1, 0].map((n) => n * pitch));
    const order = [...rows].sort((a, b) => a.owner!.row - b.owner!.row);
    expect(order.map((e) => e.owner!.row)).toEqual(rows.map((_, i) => i));
    expect(order.slice(0, 4).map((e) => e.color)).toEqual(['blue', 'red', 'green', 'white']);
  });

  it('줄 높이를 함께 내고, 처음 본 뒤로 바꾸지 않는다(D504)', async () => {
    const { rows, pitch } = await read([0, 0, 600 * ROW_PITCH * 2]);
    const lines = rows.map((e) => e.line!).sort((a, b) => a - b);
    expect(lines[0]).toBeCloseTo(30 / pitch, 1);
    lines.forEach((l, i) => expect(l - lines[0]!).toBeCloseTo(i, 1));
  });
});

describe('영상 소스', () => {
  it('프레임을 돌리기 전에 멈춰도 object URL을 푼다', () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const video = {
      muted: false,
      playsInline: false,
      preload: '',
      removeAttribute() {},
      load() {},
      addEventListener() {},
      removeEventListener() {},
    };
    vi.stubGlobal('document', { createElement: () => video });
    try {
      const src = videoFileSource(new Blob(['x']));
      src.stop();
      src.stop();
      expect(revoke).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      revoke.mockRestore();
    }
  });
});

describe('영상 소스를 기다리는 중에 멈춤(1-B5)', () => {
  /** answers = 이 순서로 사건에 답한다. 다 쓰면 아무 답도 하지 않는다 */
  const stopWhileWaiting = async (answers: string[], duration: number) => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const waiting = new Map<string, () => void>();
    const video = {
      duration,
      currentTime: 0,
      removeAttribute() {},
      load() {},
      addEventListener: (ev: string, cb: () => void) => {
        if (ev === answers[0]) {
          answers.shift();
          queueMicrotask(cb);
        } else waiting.set(ev, cb);
      },
      removeEventListener() {},
    };
    vi.stubGlobal('document', { createElement: () => video });
    try {
      const src = videoFileSource(new Blob(['x']));
      const reasons: string[] = [];
      src.onEnded!((r) => reasons.push(r));
      const next = src.frames()[Symbol.asyncIterator]().next();
      await new Promise((r) => setTimeout(r, 5));
      src.stop();
      const got = await Promise.race([
        next.then((r) => r.done),
        new Promise((r) => setTimeout(() => r('멈추지 않음'), 200)),
      ]);
      return { got, reasons, revoked: revoke.mock.calls.length };
    } finally {
      vi.unstubAllGlobals();
      revoke.mockRestore();
    }
  };
  const stopped = { got: true, reasons: ['stopped'], revoked: 1 };

  it('영상 정보를, 길이를, 다음 장면을 기다리다가 멈춰도 끝나고 object URL을 푼다', async () => {
    expect(await stopWhileWaiting([], 3)).toEqual(stopped);
    expect(await stopWhileWaiting(['loadedmetadata'], Infinity)).toEqual(stopped);
    expect(await stopWhileWaiting(['loadedmetadata'], 3)).toEqual(stopped);
  });
});

describe('서포트 상세', () => {
  it('카드를 못 정한 상세 그림은 같은 그림이라도 3번까지 다시 보고, 정한 뒤에는 다시 보지 않는다', async () => {
    const detailLayout: ScreenLayout = {
      kind: 'support-detail',
      probes: [],
      art: [0.1, 0.1, 0.8, 0.5],
    };
    let matches = 0;
    const port: FrameAnalyzerPort = {
      async ingest(frame) {
        return {
          id: frame.index + 1,
          width: 500,
          height: 1000,
          area: { x: 0, y: 0, width: 500, height: 1000 },
          profileId: 'p',
          kind: 'support-detail',
          layout: detailLayout,
          list: null,
          scroll: null,
        };
      },
      // 처음 두 번은 대조 실패(전환 중), 세 번째에 찾는다
      async match(): Promise<CandidateGroup[]> {
        matches++;
        if (matches < 3) return [];
        return [{ x: 250, y: 300, hits: [{ id: '30001', count: 60, ratio: 0.6, x: 250, y: 300 }] }];
      },
      async limitBreaks() {
        return [];
      },
      async factorCards() {
        return [];
      },
      async factorNames() {
        return [];
      },
      // 같은 그림(서명이 같다)
      async crop() {
        return { width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(120) };
      },
      release() {},
      reset() {},
    };
    const ev = await runFrames(ownershipRecognizer('supports'), port, 6);
    expect(matches).toBe(3);
    expect(latest(ev).map((c) => c.alternatives[0]!.id)).toEqual(['30001']);
  });

  it('가벼운 대조로 확실하면 한 번만, 아니면 특징점을 모두 뽑아 다시 대조한다', async () => {
    const run = async (quick: number) => {
      const budgets: (number | undefined)[] = [];
      const port: FrameAnalyzerPort = {
        ...fakeAnalyzer([], []),
        match: async (_id, _rect, _kind, params) => {
          budgets.push(params?.featureBudget?.max);
          const count = params ? quick : 50;
          return [{ x: 1, y: 1, hits: [{ id: '30001', count, ratio: 0.6, x: 1, y: 1 }] }];
        },
        crop: async () => solid(120, 8, 8),
      };
      const info = {
        id: 1,
        area: { x: 0, y: 0, width: 500, height: 1000 },
        kind: 'support-detail',
        layout: { kind: 'support-detail', probes: [], art: [0.1, 0.1, 0.8, 0.5] },
      } as unknown as FrameInfo;
      const events = await ownershipRecognizer('supports').recognize(
        { index: 0, at: 0, info, kindChanged: true },
        { analyzer: port, ocr: null, signal: new AbortController().signal, options: {} },
      );
      return { budgets, score: latest(events)[0]!.alternatives[0]!.score };
    };
    expect(await run(45)).toEqual({ budgets: [2000], score: 1 });
    expect(await run(20)).toEqual({ budgets: [2000, undefined], score: 1 });
  });

  /** 카드마다 그림 대조 결과와 이름 글자를 정한 상세 화면을 차례로 연다 */
  async function openDetails(
    shots: {
      hits: [id: string, count: number][];
      text?: string;
      lb?: 0 | 1 | 2 | 3 | 4;
      /** 그림 칸의 밝기(기본: 장마다 다르다) */
      shade?: number;
      occlusions?: { x: number; y: number; width: number; height: number }[];
    }[],
  ) {
    const layout: ScreenLayout = {
      ...supportLayout,
      kind: 'support-detail',
      probes: [],
      art: [0.1, 0.1, 0.8, 0.5],
      regions: { nameBlock: [0.1, 0.7, 0.8, 0.1] },
    };
    let now = 0;
    const recognize = async () => {
      const text = shots[now]!.text ?? '';
      return {
        text,
        lines: text ? text.split('\n').map((t) => ({ text: t, confidence: 90 })) : [],
      };
    };
    const port: FrameAnalyzerPort = {
      ...fakeAnalyzer([], []),
      match: async () => [
        {
          x: 1,
          y: 1,
          hits: shots[now]!.hits.map(([id, count]) => ({ id, count, ratio: 0.6, x: 1, y: 1 })),
        },
      ],
      limitBreaks: async () => [{ value: shots[now]!.lb ?? null, marks: [] }],
      crop: async () => solid(shots[now]!.shade ?? 20 + now * 60, 8, 8),
    };
    const r = ownershipRecognizer('supports');
    const events: RecognitionEvent[] = [];
    for (; now < shots.length; now++) {
      const info = {
        id: now + 1,
        area: { x: 0, y: 0, width: 500, height: 1000 },
        kind: 'support-detail',
        layout,
        occlusions: shots[now]!.occlusions,
      } as unknown as FrameInfo;
      events.push(
        ...(await r.recognize(
          { index: now, at: now, info, kindChanged: !now },
          {
            analyzer: port,
            ocr: { recognize, dispose: async () => undefined } as unknown as OcrEngine,
            signal: new AbortController().signal,
            options: {
              supportNames: [
                { id: 'A', name: '스페셜 위크', title: '[꿈은 이루어진다]' },
                { id: 'B', name: '스페셜 위크', title: '[밤하늘의 별똥별]' },
              ],
            },
          },
        )),
      );
    }
    return latest(events);
  }

  it('글자로 정한 카드가 대표다: 그림 1위가 만점을 넘어도, 그 뒤에 그 카드를 열어도 섞이지 않는다(D308)', async () => {
    const seen = await openDetails([
      {
        hits: [
          ['A', 45],
          ['B', 25],
        ],
        text: '[밤하늘의 별똥별]\n스페셜 위크',
        lb: 3,
      },
      { hits: [['A', 60]], lb: 1 },
    ]);
    expect(seen.map((c) => [c.alternatives[0]!.id, c.limitBreak])).toEqual([
      ['B', 3],
      ['A', 1],
    ]);
  });

  it('우리 창이 돌파 마름모 줄을 가렸으면 돌파를 읽지 않는다(D310)', async () => {
    // 그림은 y 100~600, 창은 마름모 줄에 걸친다
    const panel = { x: 0, y: 590, width: 500, height: 80 };
    const seen = await openDetails([
      { hits: [['A', 60]], lb: 3 },
      { hits: [['A', 60]], lb: 0, occlusions: [panel] },
    ]);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ limitBreak: 3, limitBreakVotes: 2 });
    // 가린 채 처음 열었으면, 창을 치웠을 때 같은 그림이라도 돌파를 읽는다
    const late = await openDetails([
      { hits: [['A', 60]], lb: 0, shade: 50, occlusions: [panel] },
      { hits: [['A', 60]], lb: 2, shade: 50 },
    ]);
    expect(late[0]).toMatchObject({ limitBreak: 2, limitBreakVotes: 2 });
  });

  /** 그림 대조는 늘 실패하고 글자 영역은 늘 같은 그림인 상세 화면. texts는 OCR이 차례로 돌려주는 글자(끝나면 마지막) */
  async function readNames(texts: string[], artOf: (frame: number) => number, n = 6) {
    let reads = 0;
    const recognize = vi.fn(async () => {
      const text = texts[Math.min(reads++, texts.length - 1)]!;
      return { text, lines: text ? [{ text, confidence: 90 }] : [] };
    });
    const layout: ScreenLayout = {
      kind: 'support-detail',
      probes: [],
      art: [0.1, 0.1, 0.8, 0.5],
      regions: { nameBlock: [0.1, 0.7, 0.8, 0.1] },
    };
    const area = { x: 0, y: 0, width: 500, height: 1000 };
    const port = {
      ingest: async () => {
        throw new Error('쓰지 않음');
      },
      match: async () => [],
      limitBreaks: async () => [],
      factorCards: async () => [],
      factorNames: async () => [],
      crop: async (id: number, r: { y: number }) => ({
        width: 8,
        height: 8,
        data: new Uint8ClampedArray(8 * 8 * 4).fill(r.y < 600 ? artOf(id) : 120),
      }),
      release() {},
      reset() {},
    } as FrameAnalyzerPort;
    const r = ownershipRecognizer('supports');
    const ctx: RecognizerContext = {
      analyzer: port,
      ocr: { recognize, dispose: async () => undefined } as unknown as OcrEngine,
      signal: new AbortController().signal,
      options: { supportNames: [{ id: '30001', name: '스페셜 위크', title: '[꿈은 이루어진다]' }] },
    };
    const events: RecognitionEvent[] = [];
    for (let id = 0; id < n; id++) {
      const info: FrameInfo = {
        id,
        width: 500,
        height: 1000,
        area,
        profileId: 'p',
        kind: 'support-detail',
        layout,
        list: null,
        scroll: null,
      };
      events.push(...(await r.recognize({ index: id, at: id, info, kindChanged: !id }, ctx)));
    }
    return {
      reads: recognize.mock.calls.length,
      ids: latest(events).map((c) => c.alternatives[0]!.id),
    };
  }

  it('이름을 못 읽었으면 글자 영역이 거의 같은 다음 프레임에서 다시 읽는다', async () => {
    const r = await readNames(['', '꿈은 이루어진다'], () => 120);
    expect(r).toEqual({ reads: 2, ids: ['30001'] });
  });

  it('끝까지 못 읽으면 그림 칸이 계속 바뀌어도 같은 글자 영역은 3번까지만 읽는다', async () => {
    const r = await readNames([''], (id) => (id % 2 ? 40 : 200), 8);
    expect(r).toEqual({ reads: 3, ids: [] });
  });
});

describe('pipeline', () => {
  it('화면이 바뀔 때 screen 사건, 맡은 인식기만 부르고 끝에 finish', async () => {
    const items = grid(8);
    const script = [{ offset: 0 }, { offset: 0, kind: 'other' as const }, { offset: 0 }];
    const port = fakeAnalyzer(items, script);
    const registry = createRecognizerRegistry();
    const off = registerDefaultRecognizers(registry);
    expect(registry.ids()).toEqual([
      'ownership:cards',
      'ownership:supports',
      'factor',
      'factor-reroll',
    ]);
    const events: RecognitionEvent[] = [];
    const frames = script.map((_, i) => solid(i * 60));
    const p = createCapturePipeline({
      source: arraySource(frames, { intervalMs: 1000 }),
      analyzer: port,
      profiles: [],
      registry,
      onEvent: (e) => events.push(e),
    });
    await p.run();
    expect(
      events.filter((e) => e.type === 'screen').map((e) => (e as { kind: string }).kind),
    ).toEqual(['owned-cards', 'other', 'owned-cards']);
    expect(latest(events)).toHaveLength(8);
    expect(events.at(-1)).toMatchObject({ type: 'list-end', target: 'cards' });
    expect(p.stats.processed).toBe(3);
    expect(p.stats.byKind).toEqual({ 'owned-cards': 2, other: 1 });
    off();
    expect(registry.ids()).toEqual([]);
  });

  it('파이프라인마다 흐름 이름을 붙이고, 끝나면 그 흐름만 분석기에서 지운다', async () => {
    const streams: (string | undefined)[] = [];
    const resets: { stream?: string; keepCalibration?: boolean }[] = [];
    const run = async () => {
      const base = fakeAnalyzer(grid(4), [{ offset: 0 }]);
      const port: FrameAnalyzerPort = {
        ...base,
        ingest: (f, o) => (streams.push(o.stream), base.ingest(f, o)),
        reset: (o) => void resets.push({ ...o }),
      };
      await createCapturePipeline({
        source: arraySource([solid(0)], { intervalMs: 1000 }),
        analyzer: port,
        profiles: [],
        registry: createRecognizerRegistry(),
        onEvent: () => {},
      }).run();
    };
    await run();
    await run();
    expect(streams[0]).toMatch(/^pipeline-\d+$/);
    expect(streams[1]).not.toBe(streams[0]);
    // 시작할 때 한 번, 끝날 때 한 번: 둘 다 자기 흐름만
    expect(resets.map((r) => r.stream)).toEqual([streams[0], streams[0], streams[1], streams[1]]);
  });

  /** 화면 종류 하나만 나오는 분석기. 부른 순서를 log에 남긴다 */
  const oneKind = (name: string, log: string[], kind: FrameInfo['kind']): FrameAnalyzerPort => ({
    ...fakeAnalyzer([], []),
    ingest: async (f) => {
      log.push(`${name} ingest`);
      return {
        id: f.index,
        width: 1,
        height: 1,
        area: { x: 0, y: 0, width: 1, height: 1 },
        profileId: 'p',
        kind,
        layout: null,
        list: null,
        scroll: null,
      };
    },
  });
  const tick = (ms = 5) => new Promise<void>((r) => setTimeout(r, ms));

  it('다른 파이프라인이 읽는 동안, 지금 화면을 다루지 않는 파이프라인은 다음 프레임을 분석하지 않고 기다린다', async () => {
    const log: string[] = [];
    let finishRead = () => {};
    const reading = createRecognizerRegistry();
    reading.register('slow', () => ({
      id: 'slow',
      kinds: ['support-list'],
      recognize: async () => {
        log.push('read start');
        await new Promise<void>((r) => (finishRead = r));
        log.push('read end');
        return [];
      },
    }));
    const make = (name: string, registry: typeof reading, n: number) =>
      createCapturePipeline({
        source: arraySource(
          Array.from({ length: n }, (_, i) => solid(i * 60)),
          { intervalMs: 1000 },
        ),
        analyzer: oneKind(name, log, 'support-list'),
        profiles: [],
        registry,
        onEvent: () => {},
      });
    const idle = make('idle', createRecognizerRegistry(), 3).run();
    const busy = make('busy', reading, 1).run();
    await tick(30);
    // 첫 프레임은 화면을 알아야 하므로 분석한다. 그다음부터 기다린다
    expect(log.filter((l) => l === 'idle ingest')).toHaveLength(1);
    finishRead();
    await Promise.all([idle, busy]);
    expect(log.filter((l) => l === 'idle ingest')).toHaveLength(3);
    expect(log.indexOf('read end')).toBeLessThan(log.lastIndexOf('idle ingest'));
  });

  it('기다리는 파이프라인도 멈추면 바로 끝난다', async () => {
    const log: string[] = [];
    let finishRead = () => {};
    const reading = createRecognizerRegistry();
    reading.register('slow', () => ({
      id: 'slow',
      kinds: ['support-list'],
      recognize: async () => {
        await new Promise<void>((r) => (finishRead = r));
        return [];
      },
    }));
    const make = (name: string, registry: typeof reading, n: number) =>
      createCapturePipeline({
        source: arraySource(
          Array.from({ length: n }, (_, i) => solid(i * 60)),
          { intervalMs: 1000 },
        ),
        analyzer: oneKind(name, log, 'support-list'),
        profiles: [],
        registry,
        onEvent: () => {},
      });
    const idle = make('idle', createRecognizerRegistry(), 3);
    const idleRun = idle.run();
    const busy = make('busy', reading, 1).run();
    await tick(30);
    idle.stop();
    await idleRun;
    expect(log.filter((l) => l === 'idle ingest')).toHaveLength(1);
    finishRead();
    await busy;
  });

  it('녹화 영상은 멈춘 동안 다음 프레임을 당기지 않고, 재개하면 이어서 처리한다', async () => {
    const port = fakeAnalyzer(
      grid(4),
      Array.from({ length: 6 }, () => ({ offset: 0 })),
    );
    let pulled = 0;
    const base = arraySource(
      Array.from({ length: 6 }, (_, i) => solid(i * 40)),
      { intervalMs: 1000 },
    );
    const source = {
      ...base,
      kind: 'video' as const,
      async *frames() {
        for await (const f of base.frames()) {
          pulled++;
          yield f;
        }
      },
    };
    let n = 0;
    const p = createCapturePipeline({
      source,
      analyzer: port,
      profiles: [],
      registry: createRecognizerRegistry(),
      onEvent: () => {},
      onFrame: () => {
        if (++n === 2) p.pause();
      },
    });
    const done = p.run();
    await new Promise((r) => setTimeout(r, 30));
    expect(p.stats.processed).toBe(2);
    expect(pulled).toBe(2);
    p.resume();
    await done;
    expect(p.stats.processed).toBe(6);
  });

  /** 비트맵 프레임 n장. 닫은 프레임의 번호를 남긴다 */
  const bitmaps = (n: number, kind: FrameSource['kind'] = 'android') => {
    const closed: number[] = [];
    const source: FrameSource = {
      kind,
      label: '화면',
      async *frames() {
        for (let index = 0; index < n; index++)
          yield {
            index,
            at: index * 1000,
            width: 8,
            height: 8,
            pixels: { width: 8, height: 8, close: () => void closed.push(index) } as ImageBitmap,
          };
      },
      stop() {},
    };
    return { source, closed };
  };
  /** 미리보기 단계에서 act를 부르는 파이프라인. 분석한 프레임의 번호를 남긴다 */
  const previewing = async (
    kind: FrameSource['kind'],
    act: (p: CapturePipeline, index: number) => void,
    fail = -1,
  ) => {
    const { source, closed } = bitmaps(3, kind);
    const log: string[] = [];
    const seen: number[] = [];
    const base = oneKind('p', log, 'support-list');
    const p: CapturePipeline = createCapturePipeline({
      source,
      analyzer: {
        ...base,
        ingest: async (f, opts) => {
          seen.push(f.index);
          if (f.index === fail) throw new Error('분석 실패');
          return base.ingest(f, opts);
        },
      },
      profiles: [],
      registry: createRecognizerRegistry(),
      sampler: { skipSimilar: false },
      beforeIngest: async (f) => {
        await tick(1);
        act(p, f.index);
      },
      onEvent: () => {},
    });
    await p.run();
    return { seen, closed, errors: p.stats.errors };
  };

  it('읽은 것을 잊으라고 하면 연결은 두고 같은 화면을 처음부터 다시 읽는다. 남기라고 한 인식기는 그대로다(D480)', async () => {
    const registry = createRecognizerRegistry();
    /** 한 번 낸 것은 다시 내지 않는 인식기. 몇 번째로 만든 것인지 낸다 */
    const once = (id: string) => {
      let made = 0;
      registry.register(id, () => {
        const n = ++made;
        let told = false;
        return {
          id,
          kinds: ['support-list'],
          recognize: async (f) => {
            await tick(1);
            // 읽는 사이 잊었다: 이 프레임에서 옛 인식기가 낸 것은 버려져야 한다
            const now = id === 'list' && f.index === 1;
            if (now) p.forget(['kept']);
            if (told && !now) return [];
            told = true;
            return [{ type: 'list-end', at: f.index * 10 + n, target: 'cards' }];
          },
        };
      });
    };
    once('list');
    once('kept');
    const events: RecognitionEvent[] = [];
    const p: CapturePipeline = createCapturePipeline({
      source: bitmaps(4).source,
      analyzer: oneKind('p', [], 'support-list'),
      profiles: [],
      registry,
      sampler: { skipSimilar: false },
      onEvent: (e) => events.push(e),
    });
    await p.run();
    const ends = events.flatMap((e) => (e.type === 'list-end' ? [e.at] : []));
    // 두 인식기가 첫 프레임에 한 번씩, 그 뒤로는 새로 만든 'list'만 셋째 프레임에 한 번
    expect(ends).toEqual([1, 1, 22]);
    // 다시 읽을 때 화면을 다시 알린다
    expect(events.filter((e) => e.type === 'screen')).toHaveLength(2);
    expect(p.stats.processed).toBe(4);
  });

  it('미리보기를 만드는 사이 끊으면 그 프레임을 분석하지 않고 닫는다(D436)', async () => {
    const r = await previewing('android', (p, i) => i === 1 && p.stop());
    expect(r.seen).toEqual([0]);
    expect(r.closed).toContain(1);
    expect(r.errors).toBe(0);
  });

  it('미리보기를 만드는 사이 일시정지하면 실시간 화면은 분석하지 않고 닫는다(D436)', async () => {
    const r = await previewing('android', (p, i) => i === 1 && p.pause());
    expect(r.seen).toEqual([0]);
    expect(r.closed).toEqual([1, 2]);
  });

  it('녹화 영상은 일시정지해도 이미 꺼낸 프레임을 건너뛰지 않는다', async () => {
    const r = await previewing('video', (p, i) => {
      if (i !== 1) return;
      p.pause();
      setTimeout(() => p.resume(), 5);
    });
    expect(r.seen).toEqual([0, 1, 2]);
  });

  it('분석이 실패한 프레임은 닫고 다음 프레임을 이어 간다(D436)', async () => {
    const r = await previewing('android', () => {}, 1);
    expect(r).toEqual({ seen: [0, 1, 2], closed: [1], errors: 1 });
  });

  it('실시간 캡처는 멈춘 동안 프레임을 버린다', async () => {
    const port = fakeAnalyzer(
      grid(4),
      Array.from({ length: 10 }, () => ({ offset: 0 })),
    );
    const registry = createRecognizerRegistry();
    let n = 0;
    const p = createCapturePipeline({
      source: arraySource(
        Array.from({ length: 10 }, (_, i) => solid(i * 20)),
        // 실시간 창 캡처: 멈춘 동안 들어온 프레임은 버린다
        { intervalMs: 1000, kind: 'window' },
      ),
      analyzer: port,
      profiles: [],
      registry,
      onEvent: () => {},
      onFrame: () => {
        n++;
        if (n === 2) p.pause();
      },
    });
    await p.run();
    expect(p.stats.processed).toBe(2);
    expect(p.paused).toBe(true);
  });
});
