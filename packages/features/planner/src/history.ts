/**
 * 되돌리기 이력(메모리에만, 최대 100단계). 편집 한 번 = 이력 한 칸.
 * 자동 탐색의 중간 결과는 미리 보기로만 보여 주고, 탐색이 끝나거나 후보를 고를 때 한 번만 남긴다(PLN 개선).
 */
import { computed, signal } from '@preact/signals';
import type { DraftNode } from '@uma/domain/lineage';
import type { PlanBase, PlannerSettings } from './store.ts';

export interface Snapshot {
  draft: readonly DraftNode[];
  base: PlanBase | null;
  settings: PlannerSettings;
}

const HISTORY_LIMIT = 100;

export function createHistory() {
  const past = signal<Snapshot[]>([]);
  const future = signal<Snapshot[]>([]);
  return {
    canUndo: computed(() => past.value.length > 0),
    canRedo: computed(() => future.value.length > 0),
    size: () => past.value.length,
    /** 되돌리거나 다시 실행하면 올 상태. 이력은 그대로다 */
    peek: (step: 'undo' | 'redo'): Snapshot | null =>
      (step === 'undo' ? past : future).value.at(-1) ?? null,
    /** 바꾸기 전 상태를 남긴다 */
    push(before: Snapshot) {
      past.value = [...past.value, structuredClone(before)].slice(-HISTORY_LIMIT);
      future.value = [];
    },
    undo(current: Snapshot): Snapshot | null {
      const prev = past.value.at(-1);
      if (!prev) return null;
      past.value = past.value.slice(0, -1);
      future.value = [...future.value, structuredClone(current)];
      return prev;
    },
    redo(current: Snapshot): Snapshot | null {
      const next = future.value.at(-1);
      if (!next) return null;
      future.value = future.value.slice(0, -1);
      past.value = [...past.value, structuredClone(current)];
      return next;
    },
    clear() {
      past.value = [];
      future.value = [];
    },
  };
}
export type History = ReturnType<typeof createHistory>;
