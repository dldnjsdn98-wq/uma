/**
 * 육성과 잇기(B19, 순수 함수). 육성에서 읽은 확인된 값과 사용자가 직접 고친 값(잠금)을 나눠 둔다.
 * 잠그지 않은 값은 육성이 말하는 대로 따라간다: 힌트 Lv이 내려가거나 습득이 풀리기도 한다.
 */
import type { TrainingBudgetSnapshot } from '@uma/schema';
import {
  clampHint,
  clampPt,
  defaultRequired,
  isLocked,
  isPurchasable,
  isRemoved,
  locksOf,
  newRow,
  type LockField,
} from './model.ts';
import type { SkillInfo, SkillLookup } from './model.ts';
import { PLAN_KEYS, type BudgetState, type RunPlan, type StoredRow } from './store.ts';

/** 따로 보관하는 지난 육성의 계획 수. 오래된 것부터 버린다 */
const MAX_PLANS = 8;

/** 육성에서 사라지면 함께 지워도 되는 행(사용자가 손댄 것이 없음) */
const isDisposable = (row: StoredRow): boolean =>
  row.source === 'training' && !row.locked?.length && !row.requiredByUser;

/** 지금 계획의 육성별 칸만 */
function planOf(s: BudgetState): RunPlan {
  const { points, rows, pointsLocked, link, removed } = s;
  return {
    points,
    rows,
    ...(pointsLocked ? { pointsLocked } : {}),
    ...(link ? { link } : {}),
    ...(removed ? { removed } : {}),
  };
}

const withoutPlan = (s: BudgetState): Omit<BudgetState, keyof RunPlan> =>
  Object.fromEntries(
    Object.entries(s).filter(([k]) => !(PLAN_KEYS as readonly string[]).includes(k)),
  ) as Omit<BudgetState, keyof RunPlan>;

/**
 * 다른 육성으로 바꾼다. 지금 계획은 그 육성의 것으로 넣어 두고, 전에 쓰던 계획이 있으면 꺼낸다.
 * 처음 잇는 것이면 직접 넣은 후보와 직접 적은 Pt, 직접 지운 후보만 가져온다. 어느 육성의 것인지 모르는 옛 Pt와 힌트는 버린다
 */
export function switchPlan(state: BudgetState, activeId: string): BudgetState {
  const from = state.link?.activeId;
  if (from === activeId) return state;
  const rest = withoutPlan(state);
  const plans = { ...rest.plans };
  const saved = plans[activeId];
  delete plans[activeId];
  if (from) plans[from] = planOf(state);
  const kept = Object.entries(plans).slice(-MAX_PLANS);
  const { plans: _, ...settings } = rest;
  const fresh: RunPlan = from
    ? { points: 0, rows: [] }
    : {
        points: state.pointsLocked ? state.points : 0,
        rows: state.rows.filter((r) => !isDisposable(r)),
        ...(state.pointsLocked ? { pointsLocked: true as const } : {}),
        ...(state.removed ? { removed: state.removed } : {}),
      };
  return {
    ...settings,
    ...(saved ?? fresh),
    ...(kept.length ? { plans: Object.fromEntries(kept) } : {}),
  };
}

/** 육성이 말해서 만든 행의 키. 스킬마다 하나라 다른 육성의 같은 스킬과 키가 같다 */
const RUN_ROW = 'trn-';
export const isRunRow = (key: string): boolean => key.startsWith(RUN_ROW);

/**
 * 화면이 보이던 육성(run, 잇지 않았으면 null)의 계획을 고친다. 그사이 다른 탭이 육성을 바꿨으면 넣어 둔 그 육성의 계획을 고치고,
 * 지금 계획은 두어 다른 육성의 같은 스킬을 고치거나 지우지 않는다(B19). 고칠 계획이 없어졌으면 예외다.
 * exact = 잇기 전이나 잇기를 푼 뒤의 계획으로 대신하면 안 되는 일(초기화, 키로 육성을 가릴 수 없는 행)
 */
export function inRun(
  state: BudgetState,
  run: string | null,
  fn: (s: BudgetState) => BudgetState,
  exact = false,
): BudgetState {
  const now = state.link?.activeId ?? null;
  if (now === run) return fn(state);
  const saved = run == null ? undefined : state.plans?.[run];
  if (saved) {
    const edited = planOf(fn({ ...withoutPlan(state), ...saved }));
    return { ...state, plans: { ...state.plans, [run!]: edited } };
  }
  // 잇기 전에 넣은 것은 처음 이은 육성의 것이 된다
  if (!exact && (run == null || now == null)) return fn(state);
  throw new Error('고치던 육성의 계획이 없어졌어요');
}

/** 육성이 말하는 스킬 하나 */
interface Told {
  skill: SkillInfo;
  /** null = 배운 스킬이라 힌트를 모른다 */
  hintLv: number | null;
  screenCost: number | null;
  owned: boolean;
}

function toldSkills(snap: TrainingBudgetSnapshot, lookup: SkillLookup): Map<string, Told> {
  const out = new Map<string, Told>();
  for (const h of snap.hints) {
    const skill = lookup(h.skillId);
    if (!skill || !isPurchasable(skill)) continue;
    out.set(h.skillId, {
      skill,
      hintLv: clampHint(h.hintLv),
      screenCost: h.screenCost == null ? null : clampPt(h.screenCost),
      owned: false,
    });
  }
  for (const id of snap.owned) {
    const skill = lookup(id);
    // 진화는 살 수 없지만, 가졌으면 진화 전 스킬과 다른 갈래를 권하지 않는다
    if (skill && (isPurchasable(skill) || skill.evolvesFrom))
      out.set(id, { skill, hintLv: null, screenCost: null, owned: true });
  }
  return out;
}

function updated(before: StoredRow, told: Told): StoredRow {
  const locked = locksOf(before);
  const row: StoredRow = locked.length ? { ...before, locked: [...locked] } : before;
  const owned = isLocked(row, 'owned') ? row.owned : told.owned;
  const reviewed = isLocked(row, 'reviewed');
  if (told.hintLv == null)
    return {
      ...row,
      owned,
      reviewed: reviewed ? row.reviewed : owned || row.reviewed,
      synced: true,
    };
  const hintLv = isLocked(row, 'hintLv') ? row.hintLv : told.hintLv;
  const same = hintLv === row.hintLv;
  return {
    ...row,
    owned,
    hintLv,
    cost: isLocked(row, 'cost') ? row.cost : null,
    // 화면 비용은 그 힌트 Lv의 것이다
    screenCost: (hintLv === told.hintLv ? told.screenCost : null) ?? (same ? row.screenCost : null),
    reviewed: reviewed ? row.reviewed : true,
    synced: true,
  };
}

/** 육성의 스냅숏을 반영한다. 바뀐 것이 없으면 받은 상태를 그대로 돌려준다 */
export function applySnapshot(
  state: BudgetState,
  snap: TrainingBudgetSnapshot,
  lookup: SkillLookup,
): BudgetState {
  // 연 육성이 없으면 보던 계획을 그대로 둔다(화면은 늦은 값으로 보인다)
  if (!snap.activeId) return state;
  const s = switchPlan(state, snap.activeId);
  const told = toldSkills(snap, lookup);
  const rows: StoredRow[] = [];
  const done = new Set<string>();
  for (const row of s.rows) {
    const t = row.skillId && !done.has(row.skillId) ? told.get(row.skillId) : undefined;
    if (t) {
      done.add(row.skillId!);
      rows.push(updated(row, t));
    } else if (row.skillId && done.has(row.skillId)) rows.push(row);
    else if (!isDisposable(row))
      // 육성에서 습득으로 알았던 것이면 습득도 풀린다
      rows.push(
        row.synced && row.owned && !isLocked(row, 'owned') ? { ...row, owned: false } : row,
      );
  }
  const keys = new Set(rows.map((r) => r.key));
  /** 저장 함수가 두 번 불려도 같은 행이 되게 한다. 그 키의 행이 다른 스킬로 바뀌었으면 비켜 간다 */
  const keyOf = (id: string): string => {
    let key = `${RUN_ROW}${id}`;
    while (keys.has(key)) key += '+';
    return key;
  };
  for (const [id, t] of told) {
    if (done.has(id) || rows.length >= 2000) continue;
    if (isRemoved(s, id, t.owned)) continue;
    rows.push(
      newRow({
        key: keyOf(id),
        skillId: id,
        name: t.skill.name,
        hintLv: t.hintLv,
        screenCost: t.screenCost,
        owned: t.owned,
        reviewed: true,
        required: !t.owned && defaultRequired(t.skill),
        source: 'training',
        synced: true,
      }),
    );
  }
  const next: BudgetState = {
    ...s,
    rows,
    points: s.pointsLocked ? s.points : clampPt(snap.points ?? 0),
    link: {
      activeId: snap.activeId,
      turn: snap.turn,
      observedAt: snap.observedAt,
      ptState: snap.ptState === 'unlinked' ? 'pending' : snap.ptState,
      points: snap.points == null ? null : clampPt(snap.points),
      candidatesState: snap.candidatesState,
      discount: snap.discount === 4 || snap.discount === 10 ? snap.discount : null,
    },
  };
  return JSON.stringify(next) === JSON.stringify(state) ? state : next;
}

/** 사용자가 고친 행. 고친 값은 잠가서 육성이 덮지 않는다. [확인함]은 지금 보이는 값을 맞다고 한 것이다 */
export function editRow(state: BudgetState, key: string, patch: Partial<StoredRow>): BudgetState {
  const fields = (['hintLv', 'cost', 'owned', 'reviewed'] as const).filter((f) => f in patch);
  return {
    ...state,
    rows: state.rows.map((r) => {
      if (r.key !== key) return r;
      const before = locksOf(r);
      const confirmed = patch.reviewed ? (['hintLv', 'cost'] as const) : [];
      // 비운 값은 육성의 값이나 계산으로 돌아간다
      const cleared = new Set<LockField>(
        fields.filter((f) => (f === 'hintLv' || f === 'cost') && patch[f] == null),
      );
      const locked = [...new Set<LockField>([...before, ...fields, ...confirmed])]
        .filter((f) => !cleared.has(f))
        .sort();
      return { ...r, ...patch, ...(fields.length ? { locked } : {}) };
    }),
  };
}

/** 보유 Pt를 직접 정한다. null = 직접 정한 값을 지우고 육성의 값(없으면 모름)으로 돌아간다 */
export function setPoints(state: BudgetState, points: number | null): BudgetState {
  const { pointsLocked: _, ...rest } = state;
  return points == null
    ? { ...rest, points: state.link?.points ?? 0 }
    : { ...rest, points, pointsLocked: true };
}

export type PointsState = 'unlinked' | 'pending' | 'stale' | 'confirmed' | 'manual';
export interface PointsInfo {
  state: PointsState;
  /** null = 모름. 0은 정말 0 Pt다 */
  points: number | null;
}

/**
 * 보유 Pt를 어디까지 믿을 수 있는지. live = 이번에 켠 뒤 육성에서 값을 받은 기록(없으면 null),
 * opening = 이어서 할 기록을 여는 중(저장된 값이 그 육성의 것인지 모른다)
 */
export function pointsInfo(s: BudgetState, live: string | null, opening = false): PointsInfo {
  if (s.pointsLocked) return { state: 'manual', points: s.points };
  if (opening) return { state: 'pending', points: null };
  const { link } = s;
  // 잠금을 적기 전에 저장한 값은 어디서 온 것인지 몰라 직접 적은 것으로 본다
  if (!link) return s.points > 0 ? { state: 'manual', points: s.points } : UNKNOWN;
  if (link.ptState === 'pending' || link.points == null) return { state: 'pending', points: null };
  const now = link.ptState === 'confirmed' && live === link.activeId;
  return { state: now ? 'confirmed' : 'stale', points: link.points };
}
const UNKNOWN: PointsInfo = { state: 'unlinked', points: null };

/** 계산에 쓰는 상태 할인: 직접 고른 것이 먼저고, 없으면 스킬 화면의 비용으로 안 것 */
export const effectiveDiscount = (s: BudgetState): 0 | 4 | 10 =>
  s.discountByUser || s.discount ? s.discount : (s.link?.discount ?? 0);
