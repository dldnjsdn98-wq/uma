/**
 * 목표 주자의 고유·진화가 요구하는 스킬(D122). 실제 데이터(packages/data/generated)로 확인한다.
 * 스틸 인 러브는 '충동'을 쓴 뒤에만 고유와 진화가 발동하는데, 충동 자체의 점수는 낮다.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { planBudget } from '@uma/domain/budget';
import { buildGoalProfile } from '@uma/domain/goal';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import type { Goal, GoalProfile } from '@uma/schema/goal';
import {
  addSkill,
  chooseSkill,
  parseBackup,
  runnerTriggers,
  toBackupJson,
  updateRow,
  withRunnerTriggers,
} from './model.ts';
import { budgetStore, type BudgetState } from './store.ts';
import { pickRows } from './view.ts';

const STILL = '109701';
const URGE = '203781';
const client = createDataClient({ fetchJson: readFromDirectory() });
let index: SkillIndex;

async function profileOf(runnerCardId: string | null, excluded: string[] = []) {
  const goal: Goal = {
    id: 'g',
    name: '1월 챔미',
    target: { kind: 'competition', competitionId: 'cm40' },
    pace: '3',
    runnerCardId,
    adjustments: { required: [], excluded, weights: {} },
    balance: null,
    valuator: 'auto',
    createdAt: '',
    updatedAt: '',
  };
  const competitions = (await client.load('competitions')).items;
  const details = (await client.load('skillDetails')).items;
  const key = competitions.find((c) => c.id === 'cm40')!.courseKey!;
  const card = runnerCardId ? (await client.catalog()).card(runnerCardId)! : null;
  return buildGoalProfile(goal, {
    skills: index.all,
    details: new Map(details.map((d) => [d.id, d])),
    competitions,
    course: (await client.course(key)).course,
    margins: await client.margins(key).catch(() => null),
    runnerSkillIds: card ? [...card.skills.unique, ...card.skills.evolution] : null,
  })!;
}

/** 후보를 직접 추가한 상태(충동을 맨 뒤에 둔다) */
let state: BudgetState;
const plan = (s: BudgetState, points: number, profile: GoalProfile) =>
  planBudget(withRunnerTriggers(s.rows, runnerTriggers(profile)), points, {
    skills: index,
    profile,
  });
const ids = (p: ReturnType<typeof plan>) => (p.result.ok ? p.result.items.map((c) => c.id) : null);
const urge = (s: BudgetState) => s.rows.find((r) => r.skillId === URGE)!;

let still: GoalProfile;
beforeAll(async () => {
  index = buildSkillIndex(await client.load('skillIndex'), await client.load('skillDetails'));
  still = await profileOf(STILL);
  // 점수가 높은 일반 스킬 8개 + 충동
  const top = still.skills
    .filter((v) => v.suitable && v.score > 0 && v.skillId !== URGE)
    .map((v) => index.byId(v.skillId)!)
    .filter((s) => s.cost != null && s.rarity === 1 && !s.inherited)
    .slice(0, 8);
  state = [...top, index.byId(URGE)!].reduce<BudgetState>(
    (s, skill) => addSkill(s, skill) ?? s,
    budgetStore.defaults(),
  );
  expect(state.rows).toHaveLength(9);
});

describe('1월 챔미 선입 스틸 인 러브', () => {
  it('Pt가 빠듯해도 충동을 먼저 사고, 이유를 붙인다', () => {
    for (const points of [320, 500, 900]) {
      const p = plan(state, points, still);
      expect(ids(p)).toContain(URGE);
      const pick = pickRows(p, [], runnerTriggers(still)).find((r) => r.candidate.id === URGE)!;
      expect(pick.why).toBe('required');
      expect(pick.trigger?.kinds).toEqual(['unique', 'evolution']);
    }
    // 이 처리가 없으면 점수가 낮아 사지 않는다
    const before = planBudget(state.rows, 500, { skills: index, profile: still });
    expect(ids(before)).not.toContain(URGE);
  });

  it('우선 구매를 직접 끄면 끈 대로 둔다(백업을 거쳐도), 스킬을 다시 고르면 처음 상태', () => {
    const off = updateRow(state, urge(state).key, { required: false, requiredByUser: true });
    expect(ids(plan(off, 500, still))).not.toContain(URGE);
    const restored = parseBackup(toBackupJson(off), index.byId);
    expect(restored.ok && ids(plan(restored.state, 500, still))).not.toContain(URGE);
    const again = chooseSkill(off, urge(off).key, index.byId(URGE)!);
    expect(ids(plan(again, 500, still))).toContain(URGE);
  });

  it('목표에서 제외하면 우선 구매로 만들지 않는다', async () => {
    const p = await profileOf(STILL, [URGE]);
    expect(runnerTriggers(p).size).toBe(0);
    expect(ids(plan(state, 500, p))).not.toContain(URGE);
  });

  it('이미 습득했거나 같은 스킬이 두 줄이면 우선 구매 오류를 내지 않는다', () => {
    const owned = updateRow(state, urge(state).key, { owned: true });
    expect(plan(owned, 500, still).result.ok).toBe(true);
    const row = { ...urge(state), key: 'dup' };
    for (const second of [row, { ...row, owned: true }]) {
      const p = plan({ ...state, rows: [...state.rows, second] }, 500, still);
      expect(p.result.ok).toBe(true);
    }
  });
});

it('요구하는 스킬이 없는 주자와 주자 없는 목표는 행도 결과도 그대로다', async () => {
  const other = (await client.catalog()).cards.find((c) => c.id === '100101')!;
  for (const p of [await profileOf(null), await profileOf(other.id)]) {
    expect(withRunnerTriggers(state.rows, runnerTriggers(p))).toBe(state.rows);
    expect(plan(state, 500, p)).toEqual(planBudget(state.rows, 500, { skills: index, profile: p }));
    expect(ids(plan(state, 500, p))).not.toContain(URGE);
  }
});
