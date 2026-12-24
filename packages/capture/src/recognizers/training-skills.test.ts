import { describe, expect, it } from 'vitest';
import type { RecognitionEvent, ScreenLayout } from '@uma/schema/capture';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { trainingSkillsRecognizer } from './training-skills.ts';

/** 프레임 1000×2000, 게임 영역은 위 100px 아래(정규화 기준이 프레임인지 본다). 줄 간격 200px */
const W = 1000;
const H = 2000;
const area = { x: 0, y: 100, width: W, height: 1000 };
const layout = {
  kind: 'training-skills',
  probes: [],
  regions: {
    'row0.name': [0.1, 0.14, 0.5, 0.04],
    'row0.lv': [0.1, 0.18, 0.2, 0.04],
    'row1.name': [0.1, 0.34, 0.5, 0.04],
  },
} as unknown as ScreenLayout;
const list = { x: 50, y: 200, width: 900, height: 600 };
const NAMES = ['외장 탱크', '좋은 출발', '직선 가속', '코너 회복', '선행 직선', '마지막 줄'];

/** 줄 이름은 자른 자리의 내용 좌표로 정해진다. 픽셀은 줄무늬(글자가 있는 것처럼)만 */
function setup() {
  const names = [...NAMES];
  const r = trainingSkillsRecognizer();
  let offset = 0;
  let row = 0;
  let index = 0;
  let isName = true;
  const analyzer = {
    async crop(_id: number, rect: { x: number; y: number; width: number; height: number }) {
      const y = rect.y - 240 + offset;
      row = Math.floor(y / 200 + 0.01);
      isName = Math.abs(y - row * 200) < 20;
      const data = new Uint8ClampedArray(64 * 16 * 4);
      // 이름이 다르면 무늬도 다르다
      const p = 2 + ((names[row] ?? '').codePointAt(0)! % 5 || 0);
      for (let i = 0; i < 64 * 16; i++) data.fill((i >> p) % 2 ? 255 : 0, i * 4, i * 4 + 4);
      return { width: 64, height: 16, data };
    },
  } as unknown as FrameAnalyzerPort;
  const emitted: RecognitionEvent[] = [];
  const ctx = {
    analyzer,
    ocr: {
      recognize: async () => {
        const text = isName ? (names[row] ?? '') : '';
        return { text, lines: text ? [{ text, confidence: 90 }] : [] };
      },
    },
    signal: new AbortController().signal,
    options: {},
  } as unknown as RecognizerContext;
  const frame = (dy: number | null, o: { ok?: boolean; kindChanged?: boolean } = {}) => {
    offset += dy ?? 0;
    const info = {
      id: index,
      width: W,
      height: H,
      area,
      layout,
      list,
      scroll: dy === null ? null : { dy, ok: o.ok ?? true, error: 0 },
    };
    return r.recognize(
      { index, at: index++ * 500, info, kindChanged: o.kindChanged ?? false } as AnalyzedFrame,
      ctx,
    );
  };
  return { frame, ctx, emitted, names };
}
const rowsOf = (es: RecognitionEvent[]) => es.filter((e) => e.type === 'training-skill-rows');

describe('스킬 화면에 보이는 줄의 자리(TRN-12)', () => {
  it('보이는 줄을 프레임 기준 자리로 내고, 두 번 같게 읽으면 sure', async () => {
    const { frame } = setup();
    const first = rowsOf(await frame(null, { kindChanged: true }))[0]!;
    expect(first.moving).toBe(false);
    expect(first.rows.map((r) => [r.key, r.name, r.sure])).toEqual([
      ['k1:0', '외장 탱크', false],
      ['k1:1', '좋은 출발', false],
      ['k1:2', '직선 가속', false],
    ]);
    // 글자 묶음 240~320의 가운데 280 ± 100 → 목록 위(200)에서 잘림
    expect(first.rows[0]!.rect).toEqual([0.05, 0.1, 0.9, 0.09]);
    expect(first.rows[1]!.rect).toEqual([0.05, 0.19, 0.9, 0.1]);
    const second = await frame(0);
    expect(rowsOf(second)[0]!.rows.every((r) => r.sure)).toBe(true);
    // training-skill은 그대로 따로 나온다(같은 key)
    expect((await frame(0)).length).toBe(0);
  });

  it('움직이는 동안에는 줄을 비우고 한 번만 알린다. 멈추면 새 자리', async () => {
    const { frame } = setup();
    await frame(null, { kindChanged: true });
    await frame(0);
    expect(rowsOf(await frame(60))).toEqual([
      { type: 'training-skill-rows', at: 1000, moving: true, rows: [] },
    ]);
    expect(rowsOf(await frame(90))).toEqual([]);
    const stopped = rowsOf(await frame(0))[0]!;
    // 150px 올라감: 첫 줄은 목록 밖, 둘째 줄부터 보인다
    expect(stopped.rows.map((r) => r.key)).toEqual(['k1:1', 'k1:2', 'k1:3']);
    expect(stopped.rows[0]).toMatchObject({ name: '좋은 출발', sure: true });
    expect(stopped.rows[0]!.rect[1]).toBeCloseTo(0.19 - 0.075, 3);
  });

  it('멈춘 화면의 작은 추정 오차는 움직임이 아니고 다시 알리지 않는다', async () => {
    const { frame } = setup();
    await frame(null, { kindChanged: true });
    await frame(0);
    expect(rowsOf(await frame(0.4))).toEqual([]);
  });

  it('움직임은 줄을 읽기 전에 emit으로 먼저 나간다', async () => {
    const { frame, ctx, emitted } = setup();
    await frame(null, { kindChanged: true });
    const order: string[] = [];
    ctx.emit = (e) => {
      emitted.push(e);
      order.push('emit');
    };
    const read = ctx.ocr!.recognize;
    ctx.ocr!.recognize = (...a) => {
      order.push('ocr');
      return read(...a);
    };
    const returned = await frame(60);
    expect(order[0]).toBe('emit');
    expect(order).toContain('ocr');
    expect(emitted[0]).toMatchObject({ moving: true, rows: [] });
    expect(rowsOf(returned)).toEqual([]);
  });

  it('스크롤 없이 줄의 스킬이 바뀌면 옛 이름을 믿지 않고 새 key로 다시 읽는다', async () => {
    const { frame, names } = setup();
    await frame(null, { kindChanged: true });
    await frame(0);
    await frame(0);
    names[1] = '새로운 스킬';
    const changed = rowsOf(await frame(0))[0]!;
    expect(changed.rows[1]).toMatchObject({ key: 'k1:1~1', name: '새로운 스킬', sure: false });
    expect(changed.rows[0]).toMatchObject({ key: 'k1:0', sure: true });
    expect(rowsOf(await frame(0))[0]!.rows[1]).toMatchObject({ sure: true });
  });

  it('멈춘 화면인데 이동량을 못 구하면(글자가 적음) 같은 그림이 이어질 때 멈춘 것으로 본다', async () => {
    const { frame } = setup();
    await frame(null, { kindChanged: true });
    expect(rowsOf(await frame(0, { ok: false }))[0]!.moving).toBe(true);
    const still = rowsOf(await frame(0, { ok: false }))[0]!;
    expect(still.moving).toBe(false);
    expect(still.rows[0]).toMatchObject({ name: '외장 탱크', sure: true });
  });

  it('이동량을 못 구하면(크게 튐) 움직이는 것으로 본다. 화면에 다시 들어오면 새로 알린다', async () => {
    const { frame } = setup();
    await frame(null, { kindChanged: true });
    expect(rowsOf(await frame(0, { ok: false }))[0]).toMatchObject({ moving: true, rows: [] });
    expect(rowsOf(await frame(null, { kindChanged: true }))[0]!.rows).toHaveLength(3);
  });
});

describe('읽다가 난 오류(D68)', () => {
  const skillsOf = (es: RecognitionEvent[]) =>
    es.flatMap((e) => (e.type === 'training-skill' ? [[e.key, e.name, e.hintLv]] : []));
  /** n번째 OCR만 실패시킨다(한 줄에 이름·힌트 Lv 두 번) */
  const failAt = (ctx: RecognizerContext, n: number) => {
    const read = ctx.ocr!.recognize;
    let i = 0;
    ctx.ocr!.recognize = (...a) => (++i === n ? Promise.reject(new Error('ocr')) : read(...a));
  };

  it('5번째 OCR(셋째 줄 이름)만 실패해도 앞줄의 스킬은 나오고, 그 줄은 다음 프레임에 나온다', async () => {
    const { frame, ctx } = setup();
    failAt(ctx, 5);
    expect(skillsOf(await frame(null, { kindChanged: true }))).toEqual([
      ['k1:0', '외장 탱크', 0],
      ['k1:1', '좋은 출발', 0],
    ]);
    expect(skillsOf(await frame(0))).toContainEqual(['k1:2', '직선 가속', 0]);
  });

  it('첫 줄에서 실패해도 뒷줄은 읽는다. 힌트 Lv만 실패하면 이름도 더하지 않고 다시 읽는다', async () => {
    const { frame, ctx } = setup();
    failAt(ctx, 2);
    const first = await frame(null, { kindChanged: true });
    expect(skillsOf(first).map((x) => x[0])).toEqual(['k1:1', 'k1:2']);
    expect(rowsOf(first)[0]!.rows[0]).toMatchObject({ name: null, sure: false });
    expect(skillsOf(await frame(0))).toContainEqual(['k1:0', '외장 탱크', 0]);
  });

  it('글자 인식이 한동안 실패해도 되살아나면 바로 읽는다(D79)', async () => {
    const { frame, ctx } = setup();
    const read = ctx.ocr!.recognize;
    ctx.ocr!.recognize = () => Promise.reject(new Error('ocr'));
    await frame(null, { kindChanged: true });
    for (let i = 0; i < 9; i++) expect(skillsOf(await frame(0))).toEqual([]);
    ctx.ocr!.recognize = read;
    expect(skillsOf(await frame(0)).map((x) => x[1])).toEqual([
      '외장 탱크',
      '좋은 출발',
      '직선 가속',
    ]);
  });

  it('인식이 멈춰서 난 오류는 그대로 올린다', async () => {
    const { frame, ctx } = setup();
    const stop = new AbortController();
    (ctx as { signal: AbortSignal }).signal = stop.signal;
    failAt(ctx, 1);
    stop.abort();
    await expect(frame(null, { kindChanged: true })).rejects.toThrow('ocr');
  });
});
