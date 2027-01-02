/** 육성에서 지금 Pt와 받은 힌트를 읽어 구입장에 반영한다(B19). 구입장을 보는 동안만 부른다 */
import { createLogger } from '@uma/core';
import { intents } from '@uma/runtime';
import type { TrainingBudgetSnapshot } from '@uma/schema';
import { useEffect } from 'preact/hooks';
import { loadData } from './data.ts';
import { budgetState } from './state.ts';
import { liveRun } from './live-run.ts';
import { applySnapshot } from './sync-model.ts';

const log = createLogger('skill-budget');
const INTENT = 'training.getBudgetSnapshot';

/** 육성 도우미가 있는 앱인지(웹판에는 없다) */
export const canSync = () => intents.has(INTENT);

type Stamp = Pick<TrainingBudgetSnapshot, 'generation' | 'revision'>;
/** 지금까지 받은 가장 새 답 */
let newest: Stamp | null = null;
const isOlder = (a: Stamp, b: Stamp | null) =>
  !!b && (a.generation - b.generation || a.revision - b.revision) < 0;

/** 스냅숏을 받는다. 못 받았거나 그사이 더 새 답이 왔으면 null */
export async function readSnapshot(): Promise<TrainingBudgetSnapshot | null> {
  if (!canSync()) return null;
  try {
    const snap = await intents.send(INTENT, {});
    if (isOlder(snap, newest)) return null;
    newest = { generation: snap.generation, revision: snap.revision };
    return snap;
  } catch (e) {
    log.warn('육성 값을 읽지 못함', e instanceof Error ? e.message : 'unknown');
    liveRun.value = null;
    return null;
  }
}

/** 저장하는 동안 더 새 답이 왔는지까지 보고 반영한다 */
export const isCurrent = (snap: TrainingBudgetSnapshot) => !isOlder(snap, newest);

export async function syncTraining(): Promise<void> {
  const snap = await readSnapshot();
  if (!snap) return;
  try {
    const { index } = await loadData();
    if (!budgetState.loaded.value) await budgetState.reload();
    if (!isCurrent(snap)) return;
    const now = budgetState.value.value;
    if (applySnapshot(now, snap, index.byId) !== now)
      await budgetState.update((s) => (isCurrent(snap) ? applySnapshot(s, snap, index.byId) : s));
    if (isCurrent(snap)) liveRun.value = snap.activeId;
  } catch (e) {
    log.warn('육성 값을 반영하지 못함', e instanceof Error ? e.message : 'unknown');
    liveRun.value = null;
  }
}

/** 화면을 보는 동안 다시 읽는 간격(ms). 육성 화면을 읽는 간격보다 길다 */
const EVERY_MS = 2000;

/** 구입장을 열 때, 앱으로 돌아올 때, 보는 동안 계속 맞춘다 */
export function useTrainingSync(): void {
  useEffect(() => {
    const sync = () => void syncTraining();
    const onVisible = () => {
      // 가려진 동안 바뀌었을 수 있다: 다시 읽기 전에는 늦은 값이다
      if (document.visibilityState === 'hidden') liveRun.value = null;
      else sync();
    };
    sync();
    const timer = setInterval(() => document.visibilityState !== 'hidden' && sync(), EVERY_MS);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', onVisible);
      liveRun.value = null;
    };
  }, []);
}
