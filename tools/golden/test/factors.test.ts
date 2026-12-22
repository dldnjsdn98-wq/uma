/**
 * 골든 대조: 새 인자 평가(@uma/domain/factors)가 현행 factor-engine과 같은 판정을 내는지.
 * 1) 스킬 조건 판정을 현행 동작으로 재현하면(근간 거리 키·디버프 분류 없음·분기 사이 선후 모름, conditions.test.ts와 같은 방식)
 *    70개 개체의 상태·분류별 집계·행별 판정·사유가 모두 같다.
 * 2) 실제 판정(T05 수정 반영)과의 차이는 조건 판정의 의도된 수정 4가지에서 오는 것뿐이다.
 */
import { describe, expect, it } from 'vitest';
import {
  conditionContext,
  judgeSkill,
  judgeWithContext,
  type JudgeableSkill,
} from '@uma/domain/conditions';
import { eventRules } from '@uma/domain/event-rules';
import {
  FACTOR_CATEGORY_LABELS,
  FACTOR_ROW_STATUS_LABELS,
  FACTOR_STATUS_LABELS,
  buildFactorCatalog,
  describeReason,
  evaluateIndividual,
  type FactorContext,
  type FactorEvaluation,
} from '@uma/domain/factors';
import { raceContext, type RunningStyle } from '@uma/domain/race';
import { buildSkillIndex } from '@uma/domain/skills';
import type { FactorCatalogFile, FactorDetailsFile } from '@uma/schema/data';
import type { FactorEntry, FactorStars } from '@uma/schema/factors';
import {
  competitionsFile,
  readJson,
  skillDetailsFile,
  skillIndexFile,
  withoutFollowRule,
} from './load.ts';

interface Expected {
  status: string;
  skills: number;
  hidden: number;
  counts: Record<string, number>;
  summary: Record<string, { types: number; stars: number; unknownStars: number }>;
  reasons: string[];
  rows: { name: string; category: string; status: string }[];
}
interface GoldenFactors {
  cases: {
    eventId: string;
    style: string;
    criteria: { minSkills: number; minHidden: number; required: { name: string; stars: number }[] };
    factors: { name: string; stars: number }[];
    expected: Expected;
  }[];
}

const golden = readJson<GoldenFactors>('fixtures/golden/factor-evaluation.json');
const indexFile = skillIndexFile();
const index = buildSkillIndex(indexFile, skillDetailsFile());
const factorData = {
  details: readJson<FactorDetailsFile>('packages/data/generated/factor-details.json').items,
  catalog: readJson<FactorCatalogFile>('packages/data/generated/factor-catalog.json'),
};
/** 현재 데이터 사전 */
const currentCatalog = buildFactorCatalog({ skills: indexFile.items, ...factorData });
/**
 * 현행 데이터 재현 사전: 현행 skills.json은 일본어 이름만 있는 스킬 222개도 한국어 제공(localized)으로 표시했다
 * (T01 데이터가 고침). 그래서 일본어 이름 인자가 현행에서는 스킬 판정을 받았다.
 */
const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/;
const catalog = buildFactorCatalog({
  skills: indexFile.items.map((s) => ({ ...s, localized: s.localized || JAPANESE.test(s.name) })),
  ...factorData,
});
const competitions = new Map(competitionsFile().items.map((c) => [c.id, c]));

function contexts(eventId: string, style: RunningStyle) {
  const comp = competitions.get(eventId)!;
  const race = raceContext(comp);
  const base = {
    race: {
      ground: comp.ground,
      distance: comp.distance,
      trackId: comp.trackId,
      trackName: comp.trackName,
      turn: comp.turn,
      season: comp.season,
      weather: comp.weather,
      condition: comp.condition,
      status: comp.status,
    },
    style,
  };
  const { is_basis_distance, ...rest } = conditionContext(race, style);
  const legacyCtx = { ...rest, basis_distance: is_basis_distance };
  const legacyRules = { ...eventRules(comp), banDebuffs: false };
  const legacy: FactorContext = {
    ...base,
    judge: (s: JudgeableSkill) =>
      judgeWithContext({ ...withoutFollowRule(s), harm: null }, legacyCtx, legacyRules),
  };
  const current: FactorContext = {
    ...base,
    judge: (s: JudgeableSkill) => judgeSkill(index.byId(s.id) ?? s, race, style),
  };
  /** 먼저 발동할 분기 규칙(D44)만 뺀 지금 판정 */
  const judgeWithoutFollow = (s: JudgeableSkill) => judgeSkill(withoutFollowRule(s), race, style);
  return { legacy, current, judgeWithoutFollow };
}

const run = (c: GoldenFactors['cases'][number], ctx: FactorContext, cat = catalog) =>
  evaluateIndividual(
    {
      id: 'g',
      name: 'G',
      complete: true,
      factors: c.factors.map((f, i): FactorEntry => ({
        id: `f${i}`,
        name: f.name,
        stars: f.stars as FactorStars,
        reviewed: true,
        sources: ['golden'],
      })),
    },
    { catalog: cat, ctx, criteria: { ...c.criteria, required: c.criteria.required as never } },
  );

/** 현행 표기로 바꾼다 */
const asLegacy = (e: FactorEvaluation): Expected => ({
  status: FACTOR_STATUS_LABELS[e.status],
  skills: e.skills,
  hidden: e.hidden,
  counts: Object.fromEntries(
    Object.entries(e.counts).map(([k, v]) => [FACTOR_ROW_STATUS_LABELS[k as 'valid'], v]),
  ),
  summary: Object.fromEntries(
    Object.entries(e.summary).map(([k, v]) => [FACTOR_CATEGORY_LABELS[k as 'stat'], v]),
  ),
  // 화면 문구 '조건 인자'(SKL-03 '필수' 문구 분리)는 골든(현행 재현)과 비교할 때 현행 문구 '필수'로 되돌린다
  reasons: e.reasons.map((r) => describeReason(r).replace(/^조건 인자 /, '필수 ')),
  rows: e.rows.map((r) => ({
    name: r.name,
    category: FACTOR_CATEGORY_LABELS[r.category],
    status: FACTOR_ROW_STATUS_LABELS[r.status],
  })),
});

describe('인자 평가 골든', () => {
  golden.cases.forEach((c, i) => {
    it(`#${i} ${c.eventId} 각질 ${c.style}: 현행 조건 판정 재현 시 완전 일치`, () => {
      const { legacy } = contexts(c.eventId, Number(c.style) as RunningStyle);
      expect(asLegacy(run(c, legacy))).toEqual(c.expected);
    });
  });

  it('현재 데이터·판정과의 차이는 설명된 것뿐이다(일본어 이름 스킬 제외, 근간 거리·자기 페널티·디버프 금지·먼저 발동할 분기 불일치)', () => {
    const tally = { japanese: 0, basis: 0, penalty: 0, debuff: 0, blocked: 0 };
    for (const c of golden.cases) {
      const { legacy, current, judgeWithoutFollow } = contexts(
        c.eventId,
        Number(c.style) as RunningStyle,
      );
      const a = run(c, legacy).rows;
      const b = run(c, current, currentCatalog).rows;
      expect(b.map((r) => r.name)).toEqual(a.map((r) => r.name));
      b.forEach((row, k) => {
        const was = a[k]!;
        if (row.status === was.status && row.category === was.category) return;
        const skill = was.known?.skill;
        expect(skill, `${row.name}: 스킬이 아닌 인자의 판정이 바뀜`).toBeDefined();
        if (!row.known?.skill) {
          // 한국어 이름이 없는 스킬은 이제 사전의 스킬 판정 대상이 아니다
          expect(JAPANESE.test(row.name)).toBe(true);
          tally.japanese++;
          return;
        }
        const item = index.byId(skill!.id)!;
        const j = current.judge(item)!;
        if (j.reason === 'penalty') tally.penalty++;
        else if (j.verdict === 'banned' && item.harm === 'debuff') tally.debuff++;
        else if (
          item.conditionGroups.some((g) => /is_basis_distance/.test(g.precondition + g.condition))
        )
          tally.basis++;
        else if (j.reason === 'mismatch' && judgeWithoutFollow(item).verdict === 'dynamic')
          tally.blocked++;
        else throw new Error(`${row.name}: 설명되지 않는 차이 ${was.status} → ${row.status}`);
      });
    }
    expect(tally.japanese + tally.basis + tally.penalty + tally.debuff).toBeGreaterThan(0);
  });
});
