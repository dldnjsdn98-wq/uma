/**
 * 목표 목록 조작(순수). 저장은 store.ts, 화면은 *.tsx.
 */
import { createId } from '@uma/core';
import type { CatalogView } from '@uma/data';
import type { Competition, CoursesIndex, Race } from '@uma/schema/data';
import type { BalanceRule, Goal, GoalPace, GoalProfile, GoalTarget } from '@uma/schema/goal';
import type { GoalState } from './store.ts';

export const MAX_GOALS = 30;

const startOf = (c: Competition) => c.dates.krDate ?? c.dates.krEstimated ?? c.dates.jpDate ?? '';
const endOf = (c: Competition) => c.endKr ?? startOf(c);
export const competitionStart = startOf;

/** 목표 레이스가 끝났는지(한국 서버 종료일이 지남). 날짜가 없는 레이스·직접 입력은 끝나지 않는다 */
export function raceEnded(
  race: Pick<GoalProfile['race'], 'startKr' | 'endKr'>,
  today: string,
): boolean {
  const end = race.endKr ?? race.startKr;
  return end != null && end < today;
}

/** 진행 중 → 가장 가까운 다음 대회 → 가장 최근 대회 */
export function defaultCompetition(
  list: readonly Competition[],
  today: string,
): Competition | null {
  const sorted = [...list].sort((a, b) => startOf(a).localeCompare(startOf(b)));
  return (
    sorted.find((c) => startOf(c) <= today && today <= endOf(c)) ??
    sorted.find((c) => startOf(c) > today) ??
    sorted.at(-1) ??
    null
  );
}

/** 고른 대회를 뺀 진행 중·앞으로의 대회(가까운 것 먼저) */
export const otherUpcoming = (
  list: readonly Competition[],
  today: string,
  chosen: string | undefined,
): Competition[] =>
  list
    .filter((c) => c.id !== chosen && endOf(c) >= today)
    .sort((a, b) => startOf(a).localeCompare(startOf(b)));

export type CompetitionDay = { kind: 'ended' } | { kind: 'until' | 'from'; date: string };

/** 대회 날짜의 뜻: 끝났는지, 진행 중이면 끝나는 날, 앞으로면 시작하는 날 */
export function competitionDay(c: Competition, today: string): CompetitionDay {
  if (endOf(c) < today) return { kind: 'ended' };
  return startOf(c) <= today
    ? { kind: 'until', date: endOf(c) }
    : { kind: 'from', date: startOf(c) };
}

/** 대회 목록(최근 시작 먼저) */
export const sortedCompetitions = (list: readonly Competition[]) =>
  [...list].sort((a, b) => startOf(b).localeCompare(startOf(a)));

/** 같은 대상인지(목표 중복 판단). 필드별로 비교하고 금지 목록은 순서를 보지 않는다 */
export function sameTarget(a: GoalTarget, b: GoalTarget): boolean {
  switch (a.kind) {
    case 'competition':
      return b.kind === 'competition' && a.competitionId === b.competitionId;
    case 'race':
      return (
        b.kind === 'race' &&
        a.courseKey === b.courseKey &&
        // 둘 다 레이스를 골랐을 때만 레이스까지 본다(코스로만 보낸 요청은 같은 코스 목표로 전환)
        (a.raceId == null || b.raceId == null || a.raceId === b.raceId) &&
        a.season === b.season &&
        a.weather === b.weather &&
        a.condition === b.condition
      );
    case 'custom': {
      if (b.kind !== 'custom') return false;
      const keys = [
        'ground',
        'distance',
        'trackId',
        'turn',
        'season',
        'weather',
        'condition',
      ] as const;
      const banned = (t: typeof a) => [...new Set(t.banned)].sort().join('\n');
      return keys.every((k) => a[k] === b[k]) && banned(a) === banned(b);
    }
  }
}

/**
 * goal.setActive({ race })가 재사용할 기존 목표.
 * 주자를 주면 같은 주자 목표 → 주자 미정 목표 순(다른 주자 목표는 쓰지 않는다).
 */
export function findMatchingGoal(
  state: GoalState,
  race: GoalTarget,
  pace: GoalPace | undefined,
  runnerCardId?: string,
): Goal | undefined {
  const same = state.goals.filter(
    (g) => sameTarget(g.target, race) && (pace == null || g.pace === pace),
  );
  if (runnerCardId == null) return same[0];
  return (
    same.find((g) => g.runnerCardId === runnerCardId) ?? same.find((g) => g.runnerCardId == null)
  );
}

export interface NewGoal {
  name: string;
  target: GoalTarget;
  pace: GoalPace;
  required?: readonly string[];
  runnerCardId?: string | null;
  guideKey?: string;
  valuator?: Goal['valuator'];
}

export function createGoal(input: NewGoal, now: string): Goal {
  return {
    id: createId('goal'),
    name: input.name.trim().slice(0, 40) || '목표',
    target: input.target,
    pace: input.pace,
    runnerCardId: input.runnerCardId ?? null,
    adjustments: { required: [...new Set(input.required ?? [])], excluded: [], weights: {} },
    balance: null,
    valuator: input.valuator ?? 'auto',
    ...(input.guideKey ? { guideKey: input.guideKey } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

/** 목표를 더하고 현재 목표로 만든다(개수 상한을 넘으면 가장 오래 안 고친 목표를 뺀다) */
export function addGoal(state: GoalState, goal: Goal): GoalState {
  let goals = [...state.goals, goal];
  if (goals.length > MAX_GOALS) {
    const oldest = goals
      .filter((g) => g.id !== state.activeId && g.id !== goal.id)
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))[0];
    goals = goals.filter((g) => g !== oldest);
  }
  return { activeId: goal.id, goals };
}

/** 저장 전후로 빠진 목표(상한으로 밀려난 목표) */
export function evictedGoals(before: readonly Goal[], afterIds: ReadonlySet<string>): Goal[] {
  return before.filter((g) => !afterIds.has(g.id));
}

export function updateGoal(
  state: GoalState,
  id: string,
  patch: (g: Goal) => Goal,
  now: string,
): GoalState {
  return {
    ...state,
    goals: state.goals.map((g) => (g.id === id ? { ...patch(g), id, updatedAt: now } : g)),
  };
}

export function activate(state: GoalState, id: string): GoalState {
  return state.goals.some((g) => g.id === id) ? { ...state, activeId: id } : state;
}

/**
 * goal.setActive({ race }) 처리: 같은 대상(과 각질)의 목표가 있으면 전환하고 필수 스킬을 더한다.
 * 없으면 새로 만든다.
 */
export function applySetActive(
  state: GoalState,
  input: {
    race: GoalTarget;
    pace?: GoalPace;
    name?: string;
    required?: readonly string[];
    runnerCardId?: string;
    guideKey?: string;
  },
  defaults: { name: string; pace: GoalPace },
  now: string,
): GoalState {
  const pace = input.pace ?? defaults.pace;
  const hit = findMatchingGoal(state, input.race, input.pace, input.runnerCardId);
  if (hit) {
    const add = (input.required ?? []).filter((id) => !hit.adjustments.required.includes(id));
    const fillRunner = input.runnerCardId != null && hit.runnerCardId == null;
    const newGuide = input.guideKey != null && input.guideKey !== hit.guideKey;
    const next =
      add.length || fillRunner || newGuide
        ? updateGoal(
            state,
            hit.id,
            (g) => ({
              ...g,
              runnerCardId: fillRunner ? input.runnerCardId! : g.runnerCardId,
              ...(newGuide ? { guideKey: input.guideKey } : {}),
              adjustments: {
                ...g.adjustments,
                required: [...g.adjustments.required, ...add],
                excluded: g.adjustments.excluded.filter((id) => !add.includes(id)),
              },
            }),
            now,
          )
        : state;
    return activate(next, hit.id);
  }
  return addGoal(
    state,
    createGoal(
      {
        name: input.name ?? defaults.name,
        target: input.race,
        pace,
        required: input.required,
        runnerCardId: input.runnerCardId ?? null,
        guideKey: input.guideKey,
      },
      now,
    ),
  );
}

/** 목록에 id를 넣거나 뺀다(순서 유지, 중복 없음) */
function toggleId(list: readonly string[], id: string, on: boolean): string[] {
  const rest = list.filter((x) => x !== id);
  return on ? [...rest, id] : rest;
}

/** 필수·제외는 서로 배타 */
export function setSkillMark(
  goal: Goal,
  skillId: string,
  mark: 'required' | 'excluded' | null,
): Goal {
  const a = goal.adjustments;
  return {
    ...goal,
    adjustments: {
      ...a,
      required: toggleId(a.required, skillId, mark === 'required'),
      excluded: toggleId(a.excluded, skillId, mark === 'excluded'),
    },
  };
}

/** 필수 하나만 켜고 끈다(goal.setSkillRequired). 켤 때는 제외에서 빼고, 끌 때는 제외를 건드리지 않는다 */
export function setSkillRequired(goal: Goal, skillId: string, required: boolean): Goal {
  if (required) return setSkillMark(goal, skillId, 'required');
  const a = goal.adjustments;
  if (!a.required.includes(skillId)) return goal;
  return { ...goal, adjustments: { ...a, required: toggleId(a.required, skillId, false) } };
}

/** 가중치 1은 기본값이라 지운다 */
export function setSkillWeight(goal: Goal, skillId: string, weight: number): Goal {
  const weights = { ...goal.adjustments.weights };
  if (Math.abs(weight - 1) < 1e-9) delete weights[skillId];
  else weights[skillId] = Math.round(Math.min(3, Math.max(0, weight)) * 100) / 100;
  return { ...goal, adjustments: { ...goal.adjustments, weights } };
}

/** 균형 규칙 하나 고치기(프리셋에서 시작하면 프리셋을 복사해 저장) */
export function setBalanceRule(
  goal: Goal,
  current: readonly BalanceRule[],
  rule: BalanceRule,
): Goal {
  const base = goal.balance ?? current;
  return { ...goal, balance: base.map((r) => (r.id === rule.id ? rule : r)) };
}

/** 육성할 우마무스메 후보: 보유 먼저, 그다음 이름순. 선택한 카드는 미출시여도 목록에 둔다 */
export function runnerOptions(
  catalog: Pick<CatalogView, 'visibleCards' | 'card'>,
  owned: (id: string) => boolean,
  includeUpcoming: boolean,
  selected: string | null,
): { id: string; label: string; owned: boolean; keywords: string[] }[] {
  const cards = catalog.visibleCards({ includeUpcoming });
  const sel = selected ? catalog.card(selected) : undefined;
  if (sel && !cards.some((c) => c.id === sel.id)) cards.push(sel);
  return cards
    .map((c) => ({
      id: c.id,
      label: c.display.label,
      owned: owned(c.id),
      keywords: [c.nameJa, c.titleJa, c.id],
    }))
    .sort((a, b) => Number(b.owned) - Number(a.owned) || a.label.localeCompare(b.label, 'ko'));
}

/** 목표 대상의 마장·거리(추천용). 대회·코스를 못 찾으면 null */
export function targetRace(
  target: GoalTarget,
  base: { competitions: readonly Competition[]; courses: Pick<CoursesIndex, 'items'> },
): { ground: number; distance: number } | null {
  if (target.kind === 'competition') {
    const c = base.competitions.find((x) => x.id === target.competitionId);
    return c ? { ground: c.ground, distance: c.distance } : null;
  }
  if (target.kind === 'race') {
    const c = base.courses.items.find((x) => x.courseKey === target.courseKey);
    return c ? { ground: c.terrain, distance: c.length } : null;
  }
  return { ground: target.ground, distance: target.distance };
}

// ─── 레이스 이름으로 고르기 ──────────────────────────────

const GRADE_ORDER: Record<Race['grade'], number> = { G1: 0, G2: 1, G3: 2, OP: 3, 'Pre-OP': 4 };

/** 육성 일정 첫 칸의 달 → 계절 코드(1 봄 3~5월, 2 여름, 3 가을, 4 겨울). 일정이 없으면 0(미확인) */
export function raceSeason(race: Pick<Race, 'schedule'>): number {
  const month = race.schedule[0]?.month;
  if (month == null) return 0;
  if (month >= 3 && month <= 5) return 1;
  if (month >= 6 && month <= 8) return 2;
  if (month >= 9 && month <= 11) return 3;
  return 4;
}

/** 레이스 선택기 순서: 등급(G1 먼저) → 육성 일정에 있는 것 먼저 → 이름 */
export function sortedRaces(races: readonly Race[]): Race[] {
  return [...races].sort(
    (a, b) =>
      GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade] ||
      Number(b.schedule.length > 0) - Number(a.schedule.length > 0) ||
      a.nameKo.localeCompare(b.nameKo, 'ko'),
  );
}
