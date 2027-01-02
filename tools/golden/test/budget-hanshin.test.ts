/**
 * 골든 대조(전 과정): 목표 = cm39(한신 잔디 2200m), 평가기 = 수집 마신차만, 균형 끔.
 * 새 파이프라인(buildGoalProfile → planBudget)이 legacy preparePurchases + optimizePurchases와 같은 추천을 내는지.
 * 현행은 진화 전 스킬과 그 진화, 또는 두 진화 갈래를 함께 산다. 게임에서는 하나만 남으므로(B19) 그런 케이스(2개)는
 * 한 갈래만 고르는지를 본다.
 * 조건 판정의 의도된 수정(자기 페널티 스킬 제외, conditions.test.ts 참고)으로 갈리는 스킬이 든 케이스(3개)는 건너뛴다.
 */
import { describe, expect, it } from 'vitest';
import { buildGoalProfile, createMarginsValuator } from '@uma/domain/goal';
import { autoCost, planBudget, purchaseLower, type BudgetRow } from '@uma/domain/budget';
import type { CourseFile, MarginsFile } from '@uma/schema/data';
import type { GoalPace } from '@uma/schema/goal';
import { competitionGoal, competitions, details, index } from './goals.ts';
import { withoutFollowRule } from './legacy-judge.ts';
import { readJson } from './load.ts';

interface Case {
  eventId: string;
  style: '1' | '2' | '3' | '4';
  budget: number;
  rows: {
    id: string;
    name: string;
    cost: number;
    reviewed: boolean;
    owned: boolean;
    required: boolean;
  }[];
  prepared: { id: string; value: number | null; reason: string }[];
  expected:
    | { ok: true; ids: string[]; cost: number; value: number; remaining: number }
    | { ok: false; error: string };
}

const golden = readJson<{ cases: Case[] }>('fixtures/golden/mckp-hanshin.json');
const margins = readJson<MarginsFile>('fixtures/golden/margins-10906-legacy.json');
const course = readJson<CourseFile>('packages/data/generated/courses/10906.json').course;

const goal = (pace: GoalPace) => competitionGoal('cm39', pace);

const profiles = new Map(
  (['1', '2', '3', '4'] as const).map((p) => [
    p,
    buildGoalProfile(
      goal(p),
      {
        // 판정은 현행처럼(먼저 발동할 분기 규칙 D44 없이) 두고 나머지 과정을 대조한다
        skills: index.all.map(withoutFollowRule),
        details,
        competitions,
        course,
        margins,
      },
      { valuator: createMarginsValuator(margins) },
    )!,
  ]),
);

/** legacy 조건 판정 결과(적합 여부)와 새 판정이 다른 스킬 — 의도된 수정 */
const legacyFit = (c: Case, id: string) =>
  !/조건 불일치|금지/.test(c.prepared.find((p) => p.id === id)?.reason ?? '');

/** 진화는 진화 전 스킬로 본 id */
const rootOf = (id: string) => index.byId(id)?.evolvesFrom?.skillId ?? id;
const roots = (ids: readonly string[]) => new Set(ids.map(rootOf)).size;

const round = (v: number) => Math.round(v * 1e6) / 1e6;

describe('구입장 전 과정 골든(한신 2200, 균형 끔)', () => {
  it('케이스 32개', () => expect(golden.cases).toHaveLength(32));

  let compared = 0;
  let evolutions = 0;
  golden.cases.forEach((c, i) => {
    it(`case ${i} (각질 ${c.style})`, () => {
      const profile = profiles.get(c.style)!;
      const rows: BudgetRow[] = c.rows.map((r, k) => ({
        key: `r${k}`,
        skillId: r.id,
        name: r.name,
        hintLv: null,
        cost: r.cost,
        screenCost: null,
        reviewed: r.reviewed,
        owned: r.owned,
        required: r.required,
      }));
      const differs = c.rows.some((r) => {
        if (r.owned) return false; // 습득 행은 판정과 무관(같은 계열 차감에만 쓰임)
        const v = profile.skills[profile.index[r.id]!]!;
        return v.suitable !== legacyFit(c, r.id);
      });
      if (differs) return; // 판정 수정으로 갈리는 케이스(아래에서 개수 확인)
      compared++;
      const plan = planBudget(rows, c.budget, { skills: index, profile, balance: false });
      // 행별 증분 가치가 같다(값 없음 = null)
      for (const p of c.prepared) {
        const cand = plan.candidates.find((x) => x.id === p.id)!;
        if (!p.reason) expect(cand.value == null ? null : round(cand.value)).toBe(p.value);
        expect(cand.reason == null).toBe(!p.reason);
      }
      const res = plan.result;
      if (!c.expected.ok) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('required-invalid');
        return;
      }
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      if (roots(c.expected.ids) < c.expected.ids.length) {
        evolutions++;
        const ids = res.items.map((x) => x.id);
        expect(roots(ids)).toBe(ids.length);
        expect(res.cost).toBeLessThanOrEqual(c.budget);
        expect(round(res.value)).toBeLessThan(c.expected.value);
        // 현행의 조합에서 계열마다 값이 큰 하나만 남긴 것도 살 수 있는 조합이다: 그보다 못하면 안 된다
        const best = new Map<string, number>();
        for (const id of c.expected.ids) {
          const v = plan.candidates.find((x) => x.id === id)!.value ?? 0;
          best.set(rootOf(id), Math.max(best.get(rootOf(id)) ?? 0, v));
        }
        const floor = [...best.values()].reduce((n, v) => n + v, 0);
        expect(floor).toBeGreaterThan(0);
        expect(res.items.length).toBeGreaterThan(0);
        expect(round(res.value)).toBeGreaterThanOrEqual(round(floor));
        return;
      }
      expect(res.items.map((x) => x.id).sort()).toEqual(c.expected.ids);
      expect(res.cost).toBe(c.expected.cost);
      expect(round(res.value)).toBe(c.expected.value);
      expect(res.remaining).toBe(c.expected.remaining);
    });
  });

  it('판정 수정으로 빠진 케이스는 소수다', () => {
    expect(compared).toBeGreaterThanOrEqual(29);
    expect(evolutions).toBe(2);
  });
});

describe('대도주(escape) — 현행 NaN 수정', () => {
  const profile = buildGoalProfile(goal('escape'), {
    skills: index.all,
    details,
    competitions,
    course,
    margins,
  })!;
  // 구입 가능한 모든 스킬을 후보로(힌트 Lv0, 확인됨)
  const rows: BudgetRow[] = index.all
    .filter((s) => s.cost != null)
    .map((s, k) => ({
      key: `r${k}`,
      skillId: s.id,
      name: s.name,
      hintLv: 0,
      cost: null,
      screenCost: null,
      reviewed: true,
      owned: false,
      required: false,
    }));

  it('각질 조건이 있는 스킬도 도주로 판정되어 계산 대상이 된다', () => {
    const plan = planBudget(rows, 1500, { skills: index, profile });
    const usable = plan.candidates.filter((c) => c.reason == null);
    expect(usable.length).toBeGreaterThan(100);
    // 도주 전용 스킬(예: 도주 직선 계열)이 '조건 불일치'로 모두 빠지지 않는다
    const escapeOnly = plan.candidates.filter((c) => {
      const s = index.byId(c.id)!;
      return s.conditionGroups.some((g) => /running_style==1/.test(g.precondition + g.condition));
    });
    expect(escapeOnly.some((c) => c.reason == null)).toBe(true);
  });

  it('값·비율·결과에 NaN이 없다', () => {
    for (const balance of [true, false]) {
      const plan = planBudget(rows, 1500, { skills: index, profile, balance });
      for (const c of plan.candidates) {
        expect(Number.isNaN(c.value ?? 0)).toBe(false);
        expect(Number.isNaN(c.ratio ?? 0)).toBe(false);
        expect(Number.isNaN(c.cost ?? 0)).toBe(false);
      }
      expect(plan.result.ok).toBe(true);
      if (!plan.result.ok) continue;
      expect(Number.isFinite(plan.result.value)).toBe(true);
      expect(plan.result.cost).toBeLessThanOrEqual(1500);
      expect(plan.result.items.length).toBeGreaterThan(0);
      expect(Number.isNaN(plan.report!.value)).toBe(false);
    }
  });
});

describe('상위 단계 자동 비용: 자기 페널티 단계(×·서투름)는 더하지 않는다', () => {
  const idOf = (name: string) => index.all.find((s) => s.name === name)!.id;
  const cost = (name: string) => autoCost({ skillId: idOf(name), hintLv: 0 }, [], index, 0);

  it('실제 데이터 값(힌트 Lv0, 할인 0)', () => {
    expect(cost('시계(우) 방향○')).toBe(90);
    expect(cost('시계(우) 방향◎')).toBe(200);
    expect(cost('시계 방향의 귀신')).toBe(330);
    // 하위에 게이트 난동(출발 지연이 늘어나는 약점, D151)을 더하지 않는다
    expect(cost('집중력')).toBe(140);
    expect(cost('컨센트레이션')).toBe(280);
  });

  it('약점 단계를 습득한 주자에게도 같은 계열을 추천할 수 있다(D151)', () => {
    const row = (name: string, owned: boolean): BudgetRow => ({
      key: name,
      skillId: idOf(name),
      name,
      hintLv: 0,
      cost: null,
      screenCost: null,
      reviewed: true,
      owned,
      required: false,
    });
    const profile = buildGoalProfile(goal('2'), {
      skills: index.all,
      details,
      competitions,
      course,
      margins: null,
    })!;
    const reasons = (rows: BudgetRow[]) =>
      planBudget(rows, 1500, { skills: index, profile }).candidates.map((c) => [c.name, c.reason]);
    expect(
      reasons([row('게이트 난동', true), row('집중력', false), row('컨센트레이션', false)]),
    ).toEqual([
      ['집중력', null],
      ['컨센트레이션', null],
    ]);
    expect(reasons([row('시계(우) 방향×', true), row('시계(우) 방향○', false)])).toEqual([
      ['시계(우) 방향○', null],
    ]);
  });

  it('어떤 상위 단계의 구입 하위에도 페널티 단계가 없다(87개 스킬이 영향받던 값)', () => {
    let affected = 0;
    for (const s of index.all) {
      const all = index.lower(s.id);
      const buy = purchaseLower(index, s.id);
      expect(buy.every((l) => index.byId(l)!.harm !== 'penalty')).toBe(true);
      if (
        s.cost != null &&
        all.length !== buy.length &&
        all.some((l) => /×$/.test(index.byId(l)!.name))
      )
        affected++;
    }
    expect(affected).toBe(87);
  });
});
