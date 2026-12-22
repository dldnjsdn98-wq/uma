import { describe, expect, it } from 'vitest';
import type { FactorEntry, FactorReroll } from '@uma/schema/factors';
import { buildFactorCatalog } from '@uma/domain/factors';
import { addRecognized, addRound, keepRound, markEdited, nextRound, withoutRound } from './edit.ts';

const base: FactorReroll = {
  id: 'rr',
  name: '육성',
  rounds: [],
  keptRound: null,
  individualId: null,
  createdAt: '',
  updatedAt: '',
};
const withRounds = (...ns: number[]) => ns.reduce((r, n) => addRound(r, n, ''), base);
const row = (name: string, stars: 1 | 2 | 3 | null): FactorEntry => ({
  id: name,
  name,
  stars,
  reviewed: false,
  sources: [],
  origin: 'ocr',
});

describe('재획득 편집 규칙', () => {
  it('회차는 처음부터, 빠진 번호부터 채우고 순서대로 둔다', () => {
    expect(nextRound(base)).toBe(0);
    const r = withRounds(2, 0);
    expect(r.rounds.map((x) => x.round)).toEqual([0, 2]);
    expect(nextRound(r)).toBe(1);
    expect(addRound(r, 2, '')).toBe(r);
  });

  it('남긴 회차를 바꾸거나 지우면 등록한 개체와의 연결을 끊는다', () => {
    const r = { ...keepRound(withRounds(0, 1), 1), individualId: 'f1' };
    expect(keepRound(r, 1)).toBe(r);
    expect(keepRound(r, 0)).toMatchObject({ keptRound: 0, individualId: null });
    expect(withoutRound(r, 1)).toMatchObject({ keptRound: null, individualId: null });
    expect(withoutRound(r, 0)).toMatchObject({ keptRound: 1, individualId: 'f1' });
  });

  it('사진을 나눠 읽으면 더하고, 별이 엇갈리면 확인이 필요하다', () => {
    const catalog = buildFactorCatalog({
      skills: [],
      details: [],
      catalog: { items: [], raceNames: [] },
    });
    const { id: _a, ...speed } = row('스피드', 3);
    const { id: _b, ...power } = row('파워', 1);
    const r = addRecognized([row('스피드', 2)], [speed, power], catalog);
    expect(r.duplicates).toBe(1);
    expect(r.factors.map((f) => [f.name, f.stars, f.conflict ?? false])).toEqual([
      ['스피드', null, true],
      ['파워', 1, false],
    ]);
  });

  it('고친 줄만 직접 넣은 줄로 바꾼다', () => {
    const [a, b] = [row('스피드', 1), row('파워', 1)];
    const after = markEdited([a, b], [a, { ...b, stars: 2 }]);
    expect(after[0]).toBe(a);
    expect(after[1]!.origin).toBe('manual');
  });
});
