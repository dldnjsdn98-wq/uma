/** 부모 칸(TRN-09)에 이은 인자 개체는 쓰고 있는 것이다: 버블의 [되돌리기](`factors.undoAddIndividual`)가 지우지 않게 알린다 */
import type { TrainingEntry } from '@uma/domain/training';
import { keepIndividualsUsed } from '@uma/feature-factors/selectors';
import { keyedStore } from '@uma/runtime';
import { activeId, activeLog } from './state.ts';
import { sessionsStore } from './store.ts';

/** 칸마다 마지막 연결만 본다. 푼 것은 쓰는 것이 아니다 */
function linksTo(log: readonly TrainingEntry[], individualId: string): boolean {
  const last = new Map<number, string | null>();
  for (const e of log) if (e.kind === 'link-parent') last.set(e.slot, e.individualId);
  return [...last.values()].includes(individualId);
}

/**
 * 지금 기록은 아직 저장소에 쓰지 않았을 수 있어, 저장된 것이 아니라 열어 둔 것으로만 본다(D444). 저장된 기록은 물을 때마다 읽는다(되돌리기를 누를 때만 불린다).
 * 못 읽으면 던진다: 묻는 쪽이 쓰는 것으로 본다
 */
export async function usedAsParent(individualId: string): Promise<boolean> {
  if (linksTo(activeLog.value, individualId)) return true;
  const saved = await keyedStore(sessionsStore).list();
  // 읽는 사이에 연결했을 수 있다
  const others = saved.filter((x) => x.id !== activeId.value).map((x) => x.value.log);
  return [activeLog.value, ...others].some((log) => linksTo(log, individualId));
}

/** 앱 시작 때 한 번 */
export const wireParentUse = (): (() => void) => keepIndividualsUsed(usedAsParent);
