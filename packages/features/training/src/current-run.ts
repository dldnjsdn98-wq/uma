/** 하던 육성을 저장소에서 읽어 둔다. 밖에는 `selectors.ts`의 `currentRun`으로만 보인다 */
import { signal } from '@preact/signals';
import { getStorage, keyedStore, persisted } from '@uma/runtime';
import { sessionsStore, settingsStore, type TrainingSessionRecord } from './store.ts';

export interface CurrentRun {
  /** 마지막으로 안 턴(1~) */
  turn: number;
  /** 마지막으로 바뀐 때(ms) */
  updatedAt: number;
}

/** 저장된 기록 → 하던 육성. 끝냈거나 턴을 모르면 null(순수) */
export function currentRunOf(
  rec: Pick<TrainingSessionRecord, 'updatedAt' | 'summary'> | undefined,
): CurrentRun | null {
  const turn = rec?.summary.lastTurn;
  if (!rec || rec.summary.ended || !turn || turn < 1) return null;
  const updatedAt = Date.parse(rec.updatedAt);
  return Number.isNaN(updatedAt) ? null : { turn, updatedAt };
}

/** 읽은 기록. id가 지금 연 기록과 다르면 아직 읽는 중이다 */
export const readRun = signal<{ id: string; run: CurrentRun | null } | null>(null);
let watching = false;
let latest = 0;

/** 기록 하나를 읽는다. 늦게 끝난 앞의 읽기는 버린다 */
export function loadRun(id: string): void {
  if (!watching) {
    watching = true;
    // 육성 중 저장(같은 창)이나 백업 복원으로 바뀌면 다시 읽는다
    getStorage().subscribe(sessionsStore.name, () => {
      const now = persisted(settingsStore).value.value.activeId;
      if (now) loadRun(now);
    });
  }
  const mine = ++latest;
  const done = (run: CurrentRun | null) => {
    if (mine === latest) readRun.value = { id, run };
  };
  keyedStore(sessionsStore)
    .get(id)
    .then(
      (rec) => done(currentRunOf(rec)),
      () => done(null),
    );
}
