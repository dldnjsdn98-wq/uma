/**
 * 저장 상태 바꾸기. 편집은 commit 하나로 이력에 남기고 저장한다.
 */
import { navigate, persisted, intents } from '@uma/runtime';
import { toast } from '@uma/ui';
import { draftFromPlan, fillDraft, type DraftNode, type LineagePlan } from '@uma/domain/lineage';
import type { AptitudeKey } from '@uma/domain/grades';
import { createHistory, type Snapshot } from './history.ts';
import { m } from './messages.ts';
import { plannerStore, type PlanBase, type PlannerSettings, type PlannerState } from './store.ts';

export const plannerState = persisted(plannerStore);
export const history = createHistory();

const snapshot = (s: PlannerState): Snapshot => ({
  draft: s.draft,
  base: s.base,
  settings: s.settings,
});

/** 저장한다. 실패하면 알리고 이전 값으로 돌아간다(persisted). 저장됐는지를 돌려준다 */
function write(fn: (s: PlannerState) => PlannerState): Promise<boolean> {
  return plannerState.update(fn).then(
    () => true,
    () => {
      toast.error(m.saveFailed);
      return false;
    },
  );
}

/** 이력에 남기는 편집 */
export function commit(fn: (s: PlannerState) => Partial<PlannerState>) {
  history.push(snapshot(plannerState.value.value));
  return write((s) => ({ ...s, ...fn(s) }));
}

/** 이력에 남기지 않는 저장(대여 이력·슬롯 목록 등 편집 대상이 아닌 값) */
export const store = (fn: (s: PlannerState) => Partial<PlannerState>) =>
  write((s) => ({ ...s, ...fn(s) }));

export const setDraft = (draft: readonly DraftNode[]) => commit(() => ({ draft: [...draft] }));
export const setSettings = (patch: Partial<PlannerSettings>) =>
  commit((s) => ({ settings: { ...s.settings, ...patch } }));

/** 이 화면을 연 때의 상태(PLN-06 '처음 입력으로 복귀'). 메모리에만 */
let original: Snapshot | null = null;
export const rememberOriginal = () =>
  void (original ??= structuredClone(snapshot(plannerState.value.value)));
export const forgetOriginal = () => void (original = null);
export const hasOriginal = () => original !== null;
/** 처음 입력으로 복귀(되돌리기로 다시 올 수 있다) */
export function resetToOriginal() {
  const o = original;
  if (!o) return Promise.resolve(false);
  return commit(() => ({ draft: [...o.draft], base: o.base, settings: { ...o.settings } }));
}

export function undo() {
  const prev = history.undo(snapshot(plannerState.value.value));
  if (prev) void write((s) => ({ ...s, ...prev, draft: [...prev.draft] }));
}
export function redo() {
  const next = history.redo(snapshot(plannerState.value.value));
  if (next) void write((s) => ({ ...s, ...next, draft: [...next.draft] }));
}

/** 자동 설계 결과 반영(이력 한 칸) */
export function applyPlan(plan: LineagePlan, output: AptitudeKey) {
  const base: PlanBase = {
    rentalStages: plan.rentalStages,
    rentalLocks: plan.rentalLocks as PlanBase['rentalLocks'],
  };
  return commit((s) => ({ draft: draftFromPlan(plan, s.draft, output), base }));
}

export const clearTree = (output: AptitudeKey) =>
  commit((s) => {
    const runner = s.draft.find((n) => n.index === 0);
    return { draft: fillDraft(runner ? [{ ...runner }] : [], output), base: null };
  });

export const canDesignDeck = () => intents.has('deck.designFor');

/** 새로 육성할 개체 → 인자작 덱(intent) */
export async function sendToDeck(cardId: string, targetSkills: readonly string[]) {
  try {
    await intents.send('deck.designFor', { cardId, targetSkills: [...targetSkills] });
    toast.success(m.deckSent);
  } catch {
    toast.error(m.saveFailed);
    navigate('/deck');
  }
}
