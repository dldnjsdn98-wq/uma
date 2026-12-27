/**
 * 이 연결에서 등록한 인자 개체. 같은 사람의 줄이 더 읽혔을 때 앞 개체를 바꾸고(`live-apply.ts`), 버블에서 되돌릴 때 쓴다.
 * 메모리에만 둔다.
 */
import { signal } from '@preact/signals';
import type { FactorEntryOut, FactorRow } from './live-review.ts';

export interface SavedIndividual {
  id: string;
  /** FactorOwner.id. 사람을 나누지 못했으면 null */
  person: string | null;
  cardId: string | null;
  factors: FactorEntryOut[];
  /** 마지막 저장에서 넣은 줄 */
  rows: FactorRow[];
  /** 마지막 저장이 앞 개체를 바꾼 것이면 앞의 것 */
  before?: SavedIndividual;
}

export const saved = signal<readonly SavedIndividual[]>([]);
/** 버블에서 마지막으로 저장한 개체 id. 앱에서 저장한 것은 버블에서 되돌리지 않는다 */
export const fromBubble = signal<readonly string[]>([]);

/** 버블에서 되돌릴 수 있는 것 */
export const undoable = (): SavedIndividual[] =>
  saved.value.filter((x) => fromBubble.value.includes(x.id));

export function forgetSaved(): void {
  saved.value = [];
  fromBubble.value = [];
}
