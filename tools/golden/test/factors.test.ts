/**
 * 골든 대조: 새 인자 평가(@uma/domain/factors)가 현행 factor-engine과 같은 판정을 내는지.
 * 1) 스킬 조건 판정을 현행 동작으로 재현하면(근간 거리 키·디버프 분류 없음·분기 사이 선후 모름, conditions.test.ts와 같은 방식)
 *    70개 개체의 상태·분류별 집계·행별 판정·사유가 모두 같다.
 *    한국 서버의 조정(D358)으로 바뀐 발동 조건도 골든을 만든 때로 되돌린다.
 * 2) 실제 판정(T05 수정 반영)과의 차이는 조건 판정의 의도된 수정 4가지에서 오는 것뿐이다.
 */
import { describe, expect, it } from 'vitest';
import { judgeSkill, type JudgeableSkill } from '@uma/domain/conditions';
import {
  FACTOR_CATEGORY_LABELS,
  FACTOR_ROW_STATUS_LABELS,
  FACTOR_STATUS_LABELS,
  buildFactorCatalog,
  describeRowReason,
  evaluateIndividual,
  type FactorContext,
  type FactorEvaluation,
  type FactorReason,
} from '@uma/domain/factors';
import { raceContext, type RunningStyle } from '@uma/domain/race';
import type { FactorEntry, FactorStars } from '@uma/schema/factors';
import { competitionById, index, skillsFile, withOldConditions } from './goals.ts';
import { legacyJudge, usesBasisDistance, withoutFollowRule } from './legacy-judge.ts';
import { factorFiles, readJson } from './load.ts';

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
const factorData = factorFiles();
/** 현재 데이터 사전 */
const currentCatalog = buildFactorCatalog({ skills: skillsFile.items, ...factorData });
/**
 * 현행 데이터 재현 사전: 현행은 일본어 이름과 한국 미출시 카드의 영문 이름도 한국어 제공(localized)으로 표시했다
 * (T01 데이터가 고침, D143~D145). 그래서 그 이름의 인자도 판정을 받았다. 표시만 현행 값으로 되돌린다.
 */
const legacySkills = new Map(
  readJson<{ skills: { id: number; localized: boolean }[] }>(
    'legacy/dist/data/skills.json',
  ).skills.map((s) => [String(s.id), s.localized]),
);
const legacyFactors = new Map(
  readJson<{ entries: { name: string; localized: boolean }[] }>(
    'legacy/dist/data/factor-details.json',
  ).entries.map((f) => [f.name, f.localized]),
);
const catalog = buildFactorCatalog({
  skills: skillsFile.items.map((s) => ({
    ...withOldConditions(s),
    localized: legacySkills.get(s.id)!,
  })),
  details: factorData.details.map((f) => ({ ...f, localized: legacyFactors.get(f.name)! })),
  catalog: factorData.catalog,
});

/** 현행은 확인된 이름으로 봤지만 지금 데이터는 미확인으로 보는 이름 */
const unconfirmed = new Set([
  ...skillsFile.items.filter((s) => !s.localized && legacySkills.get(s.id)).map((s) => s.name),
  ...factorData.details.filter((f) => !f.localized && legacyFactors.get(f.name)).map((f) => f.name),
]);

function contexts(eventId: string, style: RunningStyle) {
  const comp = competitionById.get(eventId)!;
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
  const legacy: FactorContext = {
    ...base,
    judge: legacyJudge(comp, style),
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

/** 까닭의 현행 문구. 화면 문구(describeReason)는 바뀌어도 되므로 골든과는 코드와 값으로 견준다 */
function legacyReason(r: FactorReason): string {
  switch (r.code) {
    case 'min':
      return `${r.kind === 'skills' ? '유효 스킬' : '확인한 히든'} ${r.actual}/${r.min}종${r.pending ? ' · 미확인 항목 검토 필요' : ' · 미달'}`;
    case 'required-missing':
      return `필수 ${r.name} ${r.stars}★ 이상 · 없음`;
    case 'required-unreviewed':
      return `필수 ${r.name} · 인식 확인 필요`;
    case 'required-stars':
      return `필수 ${r.name} · 별 수 부족`;
    case 'required-row':
      return `필수 ${r.name} · ${describeRowReason(r.reason)}`;
    case 'incomplete':
      return '전체 목록·개체 소속 확인 전';
    case 'uncertain':
      return `인식·효과 확인 필요 ${r.count}종`;
    case 'empty':
      return '등록된 인자 없음';
    case 'estimated-race':
      return '예상 대회 조건 · 확정 공지 확인 필요';
    case 'no-goal':
      return '목표를 정하면 대회 조건으로 판정합니다';
    case 'ok':
      return '저장한 기준 충족';
  }
}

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
  reasons: e.reasons.map(legacyReason),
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

  it('현재 데이터·판정과의 차이는 설명된 것뿐이다(한국어로 확인되지 않은 이름 제외, 근간 거리·자기 페널티·디버프 금지·먼저 발동할 분기 불일치)', () => {
    const tally = { unconfirmed: 0, basis: 0, penalty: 0, debuff: 0, blocked: 0 };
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
        if (unconfirmed.has(row.name)) {
          // 한국어로 확인되지 않은 이름은 이제 사전에 없다
          tally.unconfirmed++;
          return;
        }
        const skill = was.known?.skill;
        expect(skill, `${row.name}: 스킬이 아닌 인자의 판정이 바뀜`).toBeDefined();
        const item = index.byId(skill!.id)!;
        const j = current.judge(item)!;
        if (j.reason === 'penalty') tally.penalty++;
        else if (j.verdict === 'banned' && item.harm === 'debuff') tally.debuff++;
        else if (usesBasisDistance(item)) tally.basis++;
        else if (j.reason === 'mismatch' && judgeWithoutFollow(item).verdict === 'dynamic')
          tally.blocked++;
        else throw new Error(`${row.name}: 설명되지 않는 차이 ${was.status} → ${row.status}`);
      });
    }
    expect(tally.unconfirmed + tally.basis + tally.penalty + tally.debuff).toBeGreaterThan(0);
  });
});
