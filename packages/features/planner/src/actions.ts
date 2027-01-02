/**
 * 저장 상태 바꾸기. 편집은 commit 하나로 이력에 남기고 저장한다.
 */
import { navigate, persisted, intents } from '@uma/runtime';
import { toast } from '@uma/ui';
import {
  asFailure,
  draftFromPlan,
  fillDraft,
  LineageError,
  type Draft,
  type LineagePlan,
} from '@uma/domain/lineage';
import type { AptitudeKey } from '@uma/domain/grades';
import { createHistory, type Snapshot } from './history.ts';
import { m } from './messages.ts';
import { withRunner } from './model.ts';
import {
  plannerFiltersStore,
  plannerStore,
  type PlanBase,
  type PlannerSettings,
  type PlannerState,
} from './store.ts';

export const plannerState = persisted(plannerStore);
export const plannerFilters = persisted(plannerFiltersStore);
export const history = createHistory();

const snapshot = (s: PlannerState): Snapshot => ({
  draft: s.draft,
  base: s.base,
  settings: s.settings,
});

/** 목록이 가득 차 저장하지 않는다. message를 그대로 알린다 */
class FullError extends Error {}

/** 새 목록이 max개를 넘으면 저장하지 않게 던진다(store의 fn 안에서 쓴다: 저장된 최신 값으로 센다) */
export function withinLimit<T>(list: T[], max: number, message: (max: number) => string): T[] {
  if (list.length > max) throw new FullError(message(max));
  return list;
}

function failureText(e: unknown): string {
  if (e instanceof LineageError) return m.failure(asFailure(e));
  return e instanceof FullError ? e.message : m.saveFailed;
}

/**
 * 저장한다. 실패하면 알리고 이전 값으로 돌아간다(persisted). 저장됐는지를 돌려준다.
 * fn은 저장된 최신 값에서 다시 불릴 수 있다: 화면에서 읽은 값을 쓰지 말고 받은 값만 고친다
 */
async function write(fn: (s: PlannerState) => PlannerState, retry = true): Promise<boolean> {
  try {
    await plannerState.update(fn);
    return true;
  } catch (e) {
    // 다른 탭의 변경은 화면에 알려지지 않는다. 저장된 목록을 다시 읽고 한 번 더 해 본다
    if (e instanceof FullError && retry) {
      await plannerState.reload().catch(() => undefined);
      return write(fn, false);
    }
    toast.error(failureText(e));
    return false;
  }
}

/** 저장하고, 됐으면 고치기 직전의 상태를, 안 됐으면 null을 돌려준다 */
async function replace(fn: (s: PlannerState) => PlannerState): Promise<Snapshot | null> {
  let before: Snapshot | null = null;
  // fn이 저장된 최신 값에서 다시 불리면 그 값이 직전 상태다(앞의 편집이 저장되지 않은 때 등)
  const saved = await write((s) => {
    before = snapshot(s);
    return fn(s);
  });
  return saved ? before : null;
}

type Kind = 'edit' | 'undo' | 'redo';
/** 앞서 시작한 편집과 되돌리기가 모두 끝나는 때 */
let settled: Promise<unknown> = Promise.resolve();
/** 차례를 기다리는 것이 있는 줄의 길이. 0이 아니면 새 편집도 줄을 선다 */
let queued = 0;
/** 아직 끝나지 않은 마지막 것. 다 끝났으면 null */
let last: { kind: Kind; done: Promise<boolean> } | null = null;

/** 누른 순서대로 한다. wait가 아니면 기다리지 않고 바로 시작한다. 저장됐는지를 돌려준다 */
function inOrder(kind: Kind, wait: boolean, run: () => Promise<boolean>): Promise<boolean> {
  if (wait) queued++;
  const done: Promise<boolean> = (wait ? settled.then(run) : run()).finally(() => {
    if (wait) queued--;
    if (last?.done === done) last = null;
  });
  last = { kind, done };
  settled = Promise.allSettled([settled, done]);
  return done;
}

/**
 * 이력에 남기는 편집. 저장된 뒤에만 이력에 넣는다. 화면은 바로 바뀌지만,
 * 되돌리기가 차례를 기다리는 동안에는 누른 순서를 지키려고 그 뒤에 한다
 */
export const commit = (fn: (s: PlannerState) => Partial<PlannerState>): Promise<boolean> =>
  inOrder('edit', queued > 0, async () => {
    const before = await replace((s) => ({ ...s, ...fn(s) }));
    if (before) history.push(before);
    return !!before;
  });

/** 이력에 남기지 않는 저장(대여 이력·슬롯 목록 등 편집 대상이 아닌 값) */
export const store = (fn: (s: PlannerState) => Partial<PlannerState>) =>
  write((s) => ({ ...s, ...fn(s) }));

/**
 * 초안 편집. fn은 저장된 초안(비어 있는 #0에는 주자를 넣은 것)을 받아 고친 초안을 돌려준다.
 * 할 수 없는 편집(LineageError)이면 이력을 남기지 않고 바로 던진다
 */
export function editDraft(
  runnerId: string | undefined,
  fn: (draft: Draft, state: PlannerState) => Draft,
) {
  const edit = (s: PlannerState) => ({ draft: [...fn(withRunner(s.draft, runnerId), s)] });
  edit(plannerState.value.value);
  return commit(edit);
}

type SettingsPatch = Partial<PlannerSettings>;
/** 설정 편집. 지금 값에 더하거나 빼는 편집은 함수로 넘긴다 */
export const setSettings = (patch: SettingsPatch | ((s: PlannerSettings) => SettingsPatch)) =>
  commit((s) => ({
    settings: { ...s.settings, ...(typeof patch === 'function' ? patch(s.settings) : patch) },
  }));

/** '계승 전용 개체만'(B12). 되돌리기 이력에는 남기지 않는다 */
export const setInheritOnlyFilter = (inheritOnly: boolean): Promise<void> =>
  plannerFilters.update((f) => ({ ...f, inheritOnly })).catch(() => void toast.error(m.saveFailed));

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

/**
 * 이력에서 한 칸 옮긴다. 앞의 것이 모두 끝난 뒤에 하고, 저장된 뒤에만 이력을 옮긴다.
 * 바로 앞의 것을 물리려고 눌렀는데 그것이 저장되지 않았으면 물릴 것이 없다(더 앞의 편집을 건드리지 않는다)
 */
function step(kind: 'undo' | 'redo') {
  const target = last && last.kind !== kind ? last.done : null;
  void inOrder(kind, true, async () => {
    if (target && !(await target)) return false;
    const to = history.peek(kind);
    const before = to && (await replace((s) => ({ ...s, ...to, draft: [...to.draft] })));
    if (before) history[kind](before);
    return !!before;
  });
}
export const undo = () => step('undo');
export const redo = () => step('redo');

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
