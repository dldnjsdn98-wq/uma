import { describe, expect, it } from 'vitest';
import { hasFactorHeader, ownPart, resolveParts, toLines, type Line } from './detail.ts';
import type { CardCell } from './prepare.ts';
import type { RecognizedRow } from './recognize.ts';

const strip = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
const cell = (y: number, color: CardCell['color'] = null): CardCell => ({
  strip,
  stars: 1,
  color,
  row: 0,
  y,
  height: 50,
});

describe('toLines', () => {
  it('높이로 줄을 맞춘다. 한쪽 칸이 빠져도 밀리지 않는다', () => {
    const a = [cell(100), cell(200)];
    const b = [cell(4), cell(103), cell(198)];
    expect(toLines([a, b])).toEqual([
      [null, b[0]],
      [a[0], b[1]],
      [a[1], b[2]],
    ]);
  });
});

describe('ownPart', () => {
  const head: Line<CardCell> = [cell(0, 'stat'), cell(0, 'aptitude')];
  const plain: Line<CardCell> = [cell(0), cell(0)];
  it('띠 아래 첫 사람은 본인이고, 다음 사람부터 버린다', () => {
    expect(ownPart([head, plain, head, plain], true)).toEqual({
      kind: 'self',
      lines: [head, plain],
      closed: true,
    });
  });
  it('띠가 없으면 누군가의 첫 줄부터이거나 중간부터다', () => {
    expect(ownPart([head, plain], false)).toMatchObject({ kind: 'head', closed: false });
    expect(ownPart([plain, plain, head], false)).toMatchObject({
      kind: 'tail',
      lines: [plain, plain],
      closed: true,
    });
  });
  it('청인자 칸을 못 읽어도 적인자로 첫 줄을 안다', () => {
    expect(ownPart([plain, [null, cell(0, 'aptitude')]], false).lines).toEqual([plain]);
  });
});

it('hasFactorHeader: 위쪽에 폭을 채운 초록 띠가 있을 때만', () => {
  const img = { width: 100, height: 60, data: new Uint8ClampedArray(100 * 60 * 4).fill(240) };
  expect(hasFactorHeader(img)).toBe(false);
  for (let y = 3; y < 8; y++)
    for (let x = 0; x < 90; x++) img.data.set([118, 201, 12, 255], (y * 100 + x) * 4);
  expect(hasFactorHeader(img)).toBe(true);
});

describe('resolveParts', () => {
  const row = (text: string, confidence = 80): RecognizedRow => {
    const [name, stars] = [text.slice(0, -1), Number(text.slice(-1))];
    return {
      name,
      stars: (stars || null) as RecognizedRow['stars'],
      reviewed: false,
      origin: 'ocr',
      sources: [],
      raw: name,
      confidence,
    };
  };
  const lines = (...names: [string, string][]): Line<RecognizedRow>[] =>
    names.map(([a, b]) => [row(a), row(b)]);
  const SELF = lines(['스피드3', '중거리2'], ['뒷심1', '재팬컵2'], ['이도류2', '연전연승3']);
  const MORE = lines(['겨울 각성2', '더트 유전자1'], ['페이스 업2', '코너 가속○2']);
  const part = (
    kind: 'self' | 'head' | 'tail',
    list: Line<RecognizedRow>[],
    closed = false,
    image = 0,
  ) => ({ kind, lines: list, closed, image });
  const names = (rows: readonly RecognizedRow[]) => rows.map((r) => r.name);
  const all = (l: Line<RecognizedRow>[]) => names(l.flat() as RecognizedRow[]);

  it('마지막 줄이 겹치면 이어 붙이고 줄 번호를 이어서 매긴다', () => {
    const r = resolveParts([
      part('self', SELF),
      part('tail', [...SELF.slice(2), ...MORE], true, 1),
    ]);
    expect(names(r.rows)).toEqual(all([...SELF, ...MORE]));
    expect(r.rows.at(-1)!.position).toEqual({ image: 0, column: 1, row: 4 });
    expect(r.unsure).toEqual([]);
  });
  it('겹친 줄이 없으면 넣지 않고 알린다', () => {
    const r = resolveParts([part('self', SELF), part('tail', MORE, true, 1)]);
    expect(names(r.rows)).toEqual(all(SELF));
    expect(r.unsure.map((u) => [u.image, names(u.rows)])).toEqual([[1, all(MORE)]]);
  });
  it('본인의 목록이 끝난 것을 알면 이어지지 않는 사진은 부모의 것이라 묻지 않고 버린다', () => {
    expect(resolveParts([part('self', SELF, true), part('tail', MORE)]).unsure).toEqual([]);
  });
  it('본인의 첫 줄을 알면 다른 첫 줄로 시작하는 사진은 버리고, 같은 첫 줄이면 합친다', () => {
    const other = lines(['파워3', '더트1'], ['뒷심1', '재팬컵2']);
    expect(resolveParts([part('self', SELF), part('head', other)])).toMatchObject({
      rows: { length: 6 },
      unsure: [],
    });
    const same = resolveParts([part('self', SELF), part('head', [...SELF, ...MORE])]);
    expect(names(same.rows)).toEqual(all([...SELF, ...MORE]));
  });
  it('부모에게 같은 인자가 있어도 별이 다르거나 줄이 끊기면 잇지 않는다', () => {
    const near = lines(['이도류1', '연전연승1'], ['겨울 각성2', '더트 유전자1']);
    expect(resolveParts([part('self', SELF), part('tail', near)]).unsure).toHaveLength(1);
  });
  it('서로 다른 두 사람의 첫 화면이면 첫 사람만 넣고 나머지는 묻는다(D173)', () => {
    const other = lines(['파워3', '더트1'], ['터다지기1', '제왕상2']);
    const r = resolveParts([
      part('self', SELF),
      part('self', other, false, 1),
      part('tail', [...other.slice(1), ...MORE], true, 2),
    ]);
    expect(names(r.rows)).toEqual(all(SELF));
    // 둘째 사람을 이은 사진은 그 사람과 함께 묻는다
    expect(r.unsure.map((u) => [u.image, names(u.rows)])).toEqual([[1, all([...other, ...MORE])]]);
  });
  it('같은 사람의 첫 화면을 두 번 넣으면 합친다. 이름을 많이 잘못 읽어도 별이 모두 같으면 같은 사람이다', () => {
    const long = [...SELF, ...MORE];
    const same = resolveParts([part('self', SELF), part('self', long, false, 1)]);
    expect(names(same.rows)).toEqual(all(long));
    expect(same.unsure).toEqual([]);
    const blurred = long.map((l) =>
      l.map((c) => ({ ...c!, name: '###', confidence: 1 })),
    ) as Line<RecognizedRow>[];
    const r = resolveParts([part('self', long), part('self', blurred, false, 1)]);
    expect(names(r.rows)).toEqual(all(long));
    expect(r.unsure).toEqual([]);
  });
  it('본인의 첫 줄이 찍힌 사진이 없으면 모두 묻는다', () => {
    const r = resolveParts([part('tail', SELF), part('head', MORE, false, 1)]);
    expect(r.rows).toEqual([]);
    expect(r.unsure.map((u) => u.image)).toEqual([0, 1]);
  });
  it('겹친 칸은 더 잘 읽은 쪽을 쓰고 별은 읽힌 쪽을 쓴다', () => {
    const again: Line<RecognizedRow>[] = [[row('이도루-', 95), row('연전연승3', 10)]];
    const r = resolveParts([part('self', SELF), part('tail', again)]);
    expect(r.rows[4]).toMatchObject({ name: '이도루', stars: 2 });
    expect(r.rows[5]).toMatchObject({ confidence: 80 });
  });
});
