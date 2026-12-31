/** 읽기·대조가 잠시 실패했다 되살아날 때(D79): 실패는 읽은 횟수로 세지 않고, 되살아나면 같은 화면에서 다시 읽는다 */
import { describe, expect, it } from 'vitest';
import type { RecognitionEvent, ScreenLayout } from '@uma/schema/capture';
import type { FactorCardHit, FrameInfo, OcrEngine } from '@uma/vision';
import { CARD_FULL_INLIERS, matchScore } from './recognizers/candidates.ts';
import { factorRecognizer } from './recognizers/factor.ts';
import { ownershipRecognizer } from './recognizers/ownership.ts';
import type { FrameAnalyzerPort, RecognizerContext, ScreenRecognizer } from './registry.ts';

const FAIL = Symbol('실패');
const plain = (v: number) => ({
  width: 8,
  height: 8,
  data: new Uint8ClampedArray(8 * 8 * 4).fill(v),
});

const port = (o: Partial<FrameAnalyzerPort>): FrameAnalyzerPort => ({
  ingest: async () => {
    throw new Error('쓰지 않음');
  },
  match: async () => [],
  limitBreaks: async () => [],
  factorCards: async () => [],
  factorNames: async (_id, cards) => cards.map(() => plain(0)),
  crop: async () => plain(120),
  release() {},
  reset() {},
  ...o,
});

/** 차례로 글자를 돌려주는 OCR. FAIL이면 그 호출이 실패한다(목록이 끝나면 마지막 값) */
function fakeOcr(reads: (string | typeof FAIL)[]) {
  let calls = 0;
  const ocr = {
    async recognize() {
      const text = reads[Math.min(calls++, reads.length - 1)]!;
      if (text === FAIL) throw new Error('글자 인식 준비 실패');
      return { text, lines: text ? [{ text, confidence: 90 }] : [] };
    },
    dispose: async () => undefined,
  } as unknown as OcrEngine;
  return { ocr, calls: () => calls };
}

/** 파이프라인처럼 프레임 하나가 실패해도 다음 프레임을 이어 간다 */
async function run(
  r: ScreenRecognizer,
  ctx: Partial<RecognizerContext> & { analyzer: FrameAnalyzerPort },
  infos: Partial<FrameInfo>[],
) {
  const events: RecognitionEvent[] = [];
  let errors = 0;
  for (const [i, info] of infos.entries()) {
    const frame = {
      index: i,
      at: i,
      kindChanged: i === 0,
      info: {
        id: i,
        width: 500,
        height: 1000,
        area: { x: 0, y: 0, width: 500, height: 1000 },
        profileId: 'p',
        list: null,
        layout: null,
        scroll: { dy: 0, ok: true, error: 0 },
        ...info,
      } as FrameInfo,
    };
    try {
      events.push(
        ...(await r.recognize(frame, {
          ocr: null,
          signal: new AbortController().signal,
          options: {},
          ...ctx,
        })),
      );
    } catch {
      errors++;
    }
  }
  return { events, errors };
}
const times = <T>(n: number, v: T): T[] => Array.from({ length: n }, () => v);

describe('인자 상세', () => {
  const card: FactorCardHit = {
    column: 0,
    name: { x: 30, y: 160, width: 200, height: 30 },
    band: { x: 0, y: 200, width: 250, height: 20 },
    center: { x: 125, y: 200 },
    stars: 3,
    color: 'blue',
    whiteText: true,
    background: [0, 0, 0],
  };
  const info: Partial<FrameInfo> = {
    kind: 'factor-detail',
    layout: { kind: 'factor-detail', probes: [], columns: 2 },
    list: { x: 0, y: 100, width: 500, height: 800 },
  };
  const analyzer = port({ factorCards: async () => [card] });
  const options = { factorNames: ['스피드', '파워'] };
  const factors = (events: RecognitionEvent[]) => events.filter((e) => e.type === 'factor');

  it('글자 인식이 오래 실패해도 되살아나면 같은 카드를 읽는다', async () => {
    const { ocr, calls } = fakeOcr([...times(10, FAIL), '스피드']);
    const { events } = await run(factorRecognizer(), { analyzer, ocr, options }, times(16, info));
    expect(factors(events).at(-1)).toMatchObject({ name: '스피드', stars: 3, conflict: false });
    // 되살아난 뒤에는 전처럼 3번만 읽는다
    expect(calls()).toBe(13);
  });

  it('한 카드를 못 읽어도 나머지 카드와 이미 본 별·색은 낸다', async () => {
    const other = { ...card, column: 1, center: { x: 375, y: 200 }, stars: 1 as const };
    const two = port({ factorCards: async () => [card, other] });
    const { ocr } = fakeOcr([FAIL, '파워']);
    const { events, errors } = await run(factorRecognizer(), { analyzer: two, ocr, options }, [
      info,
    ]);
    expect(factors(events)).toMatchObject([
      { name: null, stars: 3 },
      { name: '파워', stars: 1 },
    ]);
    expect(errors).toBe(0);
  });

  it('글자 인식이 실패한 프레임에서도 다른 개체 알림을 잃지 않는다', async () => {
    const { ocr } = fakeOcr([FAIL]);
    const { events } = await run(factorRecognizer(), { analyzer, ocr, options }, [
      info,
      { ...info, scroll: { dy: 0, ok: false, error: 40 } },
    ]);
    expect(events.filter((e) => e.type === 'individual-change')).toHaveLength(1);
  });

  it('우리 버블이 덮은 이름과 별은 읽지 않고, 비켜난 뒤에 읽는다(D320)', async () => {
    // 덮인 동안에는 버블의 색과 글자가 별과 이름으로 읽힌다
    let hidden = true;
    const analyzerOf = port({
      factorCards: async (id) => {
        hidden = id < 4;
        return [hidden ? { ...card, stars: 1, color: 'red' } : card];
      },
    });
    const readBy = async (bubble: (typeof info.occlusions & object)[number]) => {
      const { ocr } = fakeOcr([...times(1, '파워'), '스피드']);
      const infos = Array.from({ length: 8 }, (_, i) => ({
        ...info,
        ...(i < 4 && { occlusions: [bubble] }),
      }));
      const { events } = await run(
        factorRecognizer(),
        { analyzer: analyzerOf, ocr, options },
        infos,
      );
      return factors(events);
    };
    // 이름과 별을 모두 덮음: 덮인 동안에는 카드를 내지 않는다
    const both = await readBy({ x: 100, y: 150, width: 100, height: 100 });
    expect(both[0]).toMatchObject({ stars: 3, color: 'blue' });
    expect(both.at(-1)).toMatchObject({ votes: { stars: 4 }, stars: 3, color: 'blue' });
    // 이름만 덮음: 별은 센다. 이름과 색은 비켜난 뒤의 것이다
    const name = await readBy({ x: 100, y: 100, width: 100, height: 95 });
    expect(name[0]).toMatchObject({ name: null, color: null, stars: 1 });
    expect(name.at(-1)).toMatchObject({ color: 'blue' });
    // 별만 덮음: 이름은 읽는다
    const stars = await readBy({ x: 100, y: 195, width: 100, height: 100 });
    expect(stars[0]).toMatchObject({ name: '파워', stars: null });
    expect(stars.at(-1)).toMatchObject({ stars: 3 });
  });

  it('사람을 나눌 때 초상 자리를 한 번 못 잘라도 그 뒤의 카드를 읽는다', async () => {
    let first = true;
    const flaky = port({
      factorCards: async () => [card],
      crop: async () => {
        if (first) {
          first = false;
          throw new Error('자르기 실패');
        }
        return plain(120);
      },
    });
    const { ocr } = fakeOcr(['스피드']);
    const r = factorRecognizer({ people: true });
    const at = { ...info, list: { x: 100, y: 600, width: 400, height: 300 } };
    const { events, errors } = await run(r, { analyzer: flaky, ocr, options }, times(3, at));
    expect(errors).toBe(0);
    expect(factors(events).at(-1)).toMatchObject({ name: '스피드', owner: { role: 'ancestor' } });
  });

  it('사용자가 멈춰서 난 오류는 그대로 올린다', async () => {
    const stop = new AbortController();
    const ocr = {
      recognize: async () => {
        stop.abort();
        throw new DOMException('멈춤', 'AbortError');
      },
      dispose: async () => undefined,
    } as unknown as OcrEngine;
    const r = await run(factorRecognizer(), { analyzer, ocr, options, signal: stop.signal }, [
      info,
    ]);
    expect(r).toEqual({ events: [], errors: 1 });
  });
});

describe('서포트 상세', () => {
  const layout: ScreenLayout = {
    kind: 'support-detail',
    probes: [],
    art: [0.1, 0.1, 0.8, 0.5],
    regions: { nameBlock: [0.1, 0.7, 0.8, 0.1] },
  };
  const info: Partial<FrameInfo> = { kind: 'support-detail', layout, scroll: null };
  const options = {
    supportNames: [
      { id: '30001', name: '스페셜 위크', title: '[꿈은 이루어진다]' },
      { id: '30002', name: '사일런스 스즈카', title: '[끝없는 경치]' },
    ],
  };
  /** 그림 대조는 늘 실패하고, 프레임마다 화면 밝기(카드)를 정한다 */
  const screens = (values: number[]) => port({ crop: async (id) => plain(values[id]!) });
  const ids = (events: RecognitionEvent[]) =>
    events.flatMap((e) => (e.type === 'candidate' ? [e.alternatives[0]!.id] : []));

  it('글자 인식이 오래 실패해도 되살아나면 멈춘 화면에서 다시 읽는다', async () => {
    const { ocr, calls } = fakeOcr([...times(6, FAIL), '꿈은 이루어진다']);
    const { events } = await run(
      ownershipRecognizer('supports'),
      { analyzer: screens(times(10, 120)), ocr, options },
      times(10, info),
    );
    expect(ids(events)).toEqual(['30001']);
    // 정한 뒤에는 다시 읽지 않는다
    expect(calls()).toBe(7);
  });

  it('앞 카드를 정한 뒤 다음 카드에서 한 번 실패해도 다음 카드를 읽는다', async () => {
    const { ocr } = fakeOcr(['꿈은 이루어진다', FAIL, '끝없는 경치']);
    const { events } = await run(
      ownershipRecognizer('supports'),
      { analyzer: screens([60, 200, 200, 200]), ocr, options },
      times(4, info),
    );
    expect(ids(events)).toEqual(['30001', '30002']);
  });
});

describe('보유 목록', () => {
  const info: Partial<FrameInfo> = {
    kind: 'owned-cards',
    layout: { kind: 'owned-cards', probes: [], tile: { width: 0.2, aspect: 1 } },
    list: { x: 0, y: 100, width: 500, height: 800 },
  };
  /** 대조할 때마다 차례로 쓰는 inlier(FAIL이면 그 대조가 실패, 끝나면 마지막 값). 마지막 후보의 점수를 돌려준다 */
  async function lastScore(counts: (number | typeof FAIL)[]) {
    let calls = 0;
    const analyzer = port({
      match: async () => {
        const count = counts[Math.min(calls++, counts.length - 1)]!;
        if (typeof count !== 'number') throw new Error('대조 실패');
        return [{ x: 250, y: 400, hits: [{ id: 'c0', count, ratio: 0.5, x: 250, y: 400 }] }];
      },
    });
    const { events } = await run(ownershipRecognizer('cards'), { analyzer }, times(9, info));
    const last = events.findLast((e) => e.type === 'candidate');
    return last?.type === 'candidate' ? last.alternatives[0]!.score : null;
  }

  it('낮은 점수 카드의 재대조가 실패하면 횟수로 세지 않는다', async () => {
    expect(await lastScore([10, FAIL, FAIL, FAIL, 12, 17, 25])).toBe(
      matchScore(17, CARD_FULL_INLIERS),
    );
  });

  it('재대조가 실패한 프레임에서 찾은 카드도 다음 프레임에 낸다', async () => {
    expect(await lastScore([10, FAIL, 9])).toBe(matchScore(10, CARD_FULL_INLIERS));
  });
});
