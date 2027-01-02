/** 육성에서 지금 Pt와 받은 힌트를 읽어 구입장에 반영한다(B19). 구입장을 보는 동안만 부른다 */
import { createLogger } from '@uma/core';
import { intents } from '@uma/runtime';
import type { TrainingBudgetSnapshot } from '@uma/schema';
import { useEffect } from 'preact/hooks';
import { loadData } from './data.ts';
import { budgetState } from './state.ts';
import { liveRun, opening } from './live-run.ts';
import { applySnapshot } from './sync-model.ts';

const log = createLogger('skill-budget');
const INTENT = 'training.getBudgetSnapshot';

/** 육성 도우미가 있는 앱인지(웹판에는 없다) */
export const canSync = () => intents.has(INTENT);

type Stamp = Pick<TrainingBudgetSnapshot, 'generation' | 'revision'>;
/** late = 그사이 더 새 답이 왔음, failed = 육성 도우미가 없거나 답하지 못했음 */
export type Read = TrainingBudgetSnapshot | 'late' | 'failed';
/** 지금까지 받은 가장 새 답 */
let newest: Stamp | null = null;
const isOlder = (a: Stamp, b: Stamp | null) =>
  !!b && (a.generation - b.generation || a.revision - b.revision) < 0;

/** 스냅숏이 아니어도 육성이 말한 때를 알았으면 적는다. 그보다 앞의 것은 늦은 것이다 */
export const noteStamp = ({ generation, revision }: Stamp): void => {
  if (!isOlder({ generation, revision }, newest)) newest = { generation, revision };
};

/** 이것보다 새 답을 이미 받았는지 */
export const isLate = (stamp: Stamp) => isOlder(stamp, newest);

export async function readSnapshot(): Promise<Read> {
  if (!canSync()) return 'failed';
  try {
    const snap = await intents.send(INTENT, {});
    if (isLate(snap)) return 'late';
    noteStamp(snap);
    opening.value = !snap.activeId && snap.ptState === 'pending';
    return snap;
  } catch (e) {
    log.warn('육성 값을 읽지 못함', e instanceof Error ? e.message : 'unknown');
    liveRun.value = null;
    return 'failed';
  }
}

export async function syncTraining(): Promise<void> {
  const snap = await readSnapshot();
  if (typeof snap === 'string') return;
  try {
    const { index } = await loadData();
    if (!budgetState.loaded.value) await budgetState.reload();
    if (isLate(snap)) return;
    const now = budgetState.value.value;
    if (applySnapshot(now, snap, index.byId) !== now)
      await budgetState.update((s) => (isLate(snap) ? s : applySnapshot(s, snap, index.byId)));
    if (!isLate(snap)) liveRun.value = snap.activeId;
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
