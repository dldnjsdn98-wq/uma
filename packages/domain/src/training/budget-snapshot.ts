/** 구입장에 알릴 육성의 Pt·힌트·습득(B19). 확인한 것만 넣고, 모르는 것은 상태로 알린다 */
import type { TrainingBudgetSnapshot } from '@uma/schema';
import { hintLvsForCost, type BudgetSkills } from '../budget/index.ts';
import type { SkillDictionary } from './catalog.ts';
import { latestRead, latestTurn } from './session.ts';
import type { TrainingEntry, TrainingState } from './session-types.ts';
import { statusDiscounts } from './skill-line.ts';
import { UNKNOWN_TURN } from './turns.ts';
import { hintsForBudget, learnedSkills } from './views.ts';

/** 기록 번호(activeId·generation·revision)를 뺀 내용 */
export type BudgetSnapshotValues = Omit<
  TrainingBudgetSnapshot,
  'version' | 'activeId' | 'generation' | 'revision'
>;

export interface BudgetSnapshotInput {
  /** 열어 둔 육성이 없으면 null */
  state: TrainingState | null;
  log: readonly TrainingEntry[];
  skills: SkillDictionary | null;
  tiers: BudgetSkills | null;
  /** 지금 스킬 Pt는 스킬을 배우기 전의 값이다(D483) */
  ptSpent: boolean;
}

const UNLINKED: BudgetSnapshotValues = {
  turn: null,
  observedAt: null,
  ptState: 'unlinked',
  points: null,
  candidatesState: 'unread',
  hints: [],
  owned: [],
  discount: null,
};

export function budgetSnapshotOf(input: BudgetSnapshotInput): BudgetSnapshotValues {
  const { state, tiers } = input;
  if (!state) return UNLINKED;
  const last = latestTurn(state);
  const points = last?.skillPt ?? null;
  const fresh = latestRead(state)?.skillPt != null && !input.ptSpent && !state.ended;
  return {
    turn: last && last.turn !== UNKNOWN_TURN ? last.turn : null,
    observedAt: last?.at ?? null,
    ptState: points == null ? 'pending' : fresh ? 'confirmed' : 'stale',
    points,
    candidatesState: candidatesState(state),
    hints: candidates(state, tiers),
    owned: [...learnedSkills(state, tiers)].sort(),
    discount: discountOf(input, state),
  };
}

function candidates(
  state: TrainingState,
  tiers: BudgetSkills | null,
): BudgetSnapshotValues['hints'] {
  const learned = learnedSkills(state, tiers);
  const shown = Object.entries(state.shown ?? {});
  // 힌트 표에는 Lv0이 없다: 화면에서 본 살 수 있는 스킬을 따로 더한다
  const plain = shown
    .filter(([id, s]) => s.hintLv === 0 && !state.hints[id] && !learned.has(id))
    .map(([skillId]) => ({ skillId, hintLv: 0 }));
  const costOf = (id: string, hintLv: number): number | null => {
    const s = state.shown?.[id];
    if (s?.cost == null || s.hintLv !== hintLv) return null;
    // 자료에 기본 비용이 없는 스킬(새 계승 등)은 화면의 비용이 유일한 값이다
    const checked =
      tiers?.byId(id)?.cost == null || hintLvsForCost(tiers, id, s.cost).includes(hintLv);
    return checked ? s.cost : null;
  };
  return [...hintsForBudget(state, tiers), ...plain]
    .map((h) => ({ ...h, screenCost: costOf(h.skillId, h.hintLv) }))
    .sort((a, b) => (a.skillId < b.skillId ? -1 : 1));
}

function candidatesState(state: TrainingState): BudgetSnapshotValues['candidatesState'] {
  const shown = state.shown ?? {};
  const hints = Object.values(state.hints);
  const waiting = state.unresolved.some((u) => u.kind !== 'event');
  if (!hints.length && !waiting && !Object.keys(shown).length) return 'unread';
  const settled =
    Object.keys(shown).length > 0 &&
    !waiting &&
    // 스킬 화면을 본 뒤에 이벤트로 받은 힌트는 Lv이 더 오를 수 있다
    hints.every(
      (h) =>
        !h.uncertain &&
        (h.manual || shown[h.skillId]?.hintLv === h.hintLv || state.acquired[h.skillId]?.acquired),
    );
  return settled ? 'ready' : 'partial';
}

/** 마지막으로 본 스킬 화면의 상태 할인. 사용자가 무시한 줄은 근거가 아니다 */
function discountOf(
  { log, skills, tiers }: BudgetSnapshotInput,
  state: TrainingState,
): number | null {
  const times = Object.values(state.shown ?? {}).map((s) => s.at);
  if (!times.length) return null;
  const rejected = new Set(state.rejected);
  const at = Math.max(...times);
  return statusDiscounts(
    log.filter((e) => !rejected.has(e.key)),
    skills,
    tiers,
  )(at);
}
