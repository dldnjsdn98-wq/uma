import { describe, expect, it } from 'vitest';
import type { FactorRerollRound } from '@uma/schema/factors';
import type { GoalProfile } from '@uma/schema/goal';
import type { SkillIndexItem } from '@uma/schema/data';
import { buildFactorCatalog, onlyIn, overviewRounds, type EffectiveMarks } from './index.ts';

const skill = (id: string, name: string, versions: string[] = [], factorEligible = true) =>
  ({
    id,
    name,
    versions,
    localized: true,
    rarity: 1,
    parents: [],
    factorEligible,
    inherited: false,
    conditionGroups: [],
  }) as unknown as SkillIndexItem;
const catalog = buildFactorCatalog({
  skills: [
    skill('1', '심퍼시', ['2']),
    skill('2', '커넥트', ['1'], false),
    skill('3', '코너○', ['4']),
    skill('4', '코너◎', ['3']),
    skill('5', '직선'),
    skill('6', '금지됨'),
    skill('7', '안 맞음'),
  ],
  details: [],
  catalog: { items: [], raceNames: [] },
});
type V = { score: number; grade?: string; guideRank?: number; suitable?: boolean; code?: string };
const profile = (values: Record<string, V>) => {
  const ids = Object.keys(values);
  return {
    skills: ids.map((skillId) => {
      const v = values[skillId]!;
      return {
        skillId,
        suitable: v.suitable ?? true,
        score: v.score,
        grade: v.grade ?? 'nice',
        guideRank: v.guideRank ?? null,
        reasons: v.code ? [{ code: v.code }] : [],
        judgement: { verdict: 'ok', reason: '', matches: 1, unknownKeys: [] },
      };
    }),
    index: Object.fromEntries(ids.map((id, i) => [id, i])),
    race: { ground: 1, status: 'confirmed' },
    course: { trackName: '' },
    goal: { pace: '3' },
  } as unknown as GoalProfile;
};
const goal = profile({
  1: { score: 0.27 },
  2: { score: 0.5 },
  3: { score: 0.4 },
  4: { score: 0.6 },
  5: { score: 0.9, guideRank: 4 },
  6: { score: 0, grade: 'none', code: 'banned' },
  7: { score: 0, grade: 'none', suitable: false },
});
const round = (n: number, ...rows: [string, 1 | 2 | 3 | null][]): FactorRerollRound => ({
  round: n,
  complete: true,
  source: 'capture',
  updatedAt: '',
  factors: rows.map(([name, stars], i) => ({
    id: `${n}-${i}`,
    name,
    stars,
    reviewed: false,
    sources: [],
  })),
});
const view = (r: FactorRerollRound, marks: EffectiveMarks = {}, p: GoalProfile | null = goal) =>
  overviewRounds([r], { catalog, profile: p, marks })[0]!;
const list = (r: FactorRerollRound, marks?: EffectiveMarks, p?: GoalProfile | null) =>
  view(r, marks, p).effective.map((e) => [e.name, e.basis]);

describe('overviewRounds', () => {
  it('청·적인자와 별, 전체 수. 모르는 별은 null', () => {
    const v = view(round(0, ['스피드', 3], ['잔디', null], ['직선', 1], ['모르는 이름', 1]));
    expect(v).toMatchObject({
      stats: [{ name: '스피드', stars: 3 }],
      aptitudes: [{ name: '잔디', stars: null }],
      uniques: [],
      total: 4,
      guided: 1,
    });
  });

  it('근거가 강한 순, 같으면 스킬 가치 × 별 순. 쓸모없거나 금지된 스킬은 뺀다', () => {
    const r = round(
      0,
      ['심퍼시', 3],
      ['코너○', 1],
      ['코너◎', 1],
      ['직선', 1],
      ['금지됨', 3],
      ['안 맞음', 3],
    );
    expect(list(r)).toEqual([
      ['직선', 'guide'],
      ['심퍼시', 'good'],
      ['코너◎', 'good'],
      ['코너○', 'good'],
    ]);
    expect(list(r, { conditional: new Set(['1']), bookmarks: new Set(['3']) })).toEqual([
      ['코너◎', 'bookmark'],
      ['코너○', 'bookmark'],
      ['직선', 'guide'],
      ['심퍼시', 'conditional'],
    ]);
  });

  it('공략이나 사용자가 윗단계 스킬을 골라도 그 계열의 흰 인자를 유효로 본다', () => {
    const low = profile({ 1: { score: 0.05, grade: 'none' }, 2: { score: 0.5, guideRank: 1 } });
    expect(list(round(0, ['심퍼시', 1]), {}, low)).toEqual([['심퍼시', 'guide']]);
    expect(list(round(0, ['안 맞음', 1]), { required: new Set(['7']) })).toEqual([
      ['안 맞음', 'required'],
    ]);
    // 대회에서 금지한 스킬은 북마크해도 쓸 수 없다
    expect(list(round(0, ['금지됨', 1]), { bookmarks: new Set(['6']) })).toEqual([]);
  });

  it('목표가 없으면 필수와 북마크만 유효로 본다', () => {
    const r = round(0, ['심퍼시', 1], ['직선', 3]);
    expect(list(r, {}, null)).toEqual([]);
    expect(list(r, { bookmarks: new Set(['1']) }, null)).toEqual([['심퍼시', 'bookmark']]);
  });

  it('onlyIn: 같은 계열(○·◎)은 같은 것으로 본다', () => {
    const a = view(round(0, ['코너○', 3], ['심퍼시', 1]));
    const b = view(round(1, ['코너◎', 1]));
    expect(onlyIn(a, b).map((e) => e.name)).toEqual(['심퍼시']);
    expect(onlyIn(b, a)).toEqual([]);
  });
});
