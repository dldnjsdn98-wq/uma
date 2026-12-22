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
const catalog = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});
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

  it('사진을 더하면 사용자 줄은 두고, 별을 새로 읽으면 채우고, 못 읽으면 전 값을 남긴다', () => {
    const user = { ...row('스피드', 3), reviewed: true };
    const renamed = { ...row('근성', 2), raw: '근싱', origin: 'manual' as const };
    const round = {
      ...withRounds(0).rounds[0]!,
      factors: [user, renamed, row('파워', null), row('지능', 2)],
    };
    const read = [
      row('스피드', 2),
      { ...row('근싱', 2), raw: '근싱' },
      row('파워', 3),
      row('지능', null),
    ].map(({ id: _, ...r }) => r);
    const r = addRecognized(round, read, catalog);
    const byName = Object.fromEntries(r.round.factors.map((f) => [f.name, f.stars]));
    expect(byName).toEqual({ 스피드: 3, 근성: 2, 파워: 3, 지능: 2 });
    expect(r.round.factors.some((f) => f.conflict)).toBe(false);
    expect(r.duplicates).toBe(4);
  });

  it('새 줄과 값이 바뀐 줄만 직접 넣은 줄로 바꾼다(복사본이어도 값이 같으면 그대로)', () => {
    const [a, b] = [row('스피드', 1), row('파워', 1)];
    const after = markEdited([a, b], [{ ...a }, { ...b, stars: 2 }, row('근성', 1)]);
    expect(after.map((f) => f.origin)).toEqual(['ocr', 'manual', 'manual']);
  });
});
