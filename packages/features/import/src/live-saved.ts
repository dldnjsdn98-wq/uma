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
  /** cardId를 모를 때, 비슷해 보이는 카드. 버블에 이름을 보일 때만 쓴다 */
  guessId?: string;
  /** 앞의 모습일 때의 이름(되돌릴 때 쓴다). 모르면 없음 */
  name?: string;
  factors: FactorEntryOut[];
  /** 마지막 저장에서 넣은 줄 */
  rows: FactorRow[];
  /** 마지막 저장이 앞 개체에 더한 것이면 앞의 모습(id는 같다) */
  before?: SavedIndividual;
}

export const saved = signal<readonly SavedIndividual[]>([]);
/** 버블에서 마지막으로 저장한 개체 id. 앱에서 저장한 것은 버블에서 되돌리지 않는다 */
export const fromBubble = signal<readonly string[]>([]);

/** 버블에서 되돌릴 수 있는 것 */
export const undoable = (): SavedIndividual[] =>
  saved.value.filter((x) => fromBubble.value.includes(x.id));

const epoch = signal(0);
/** 기억을 지울 때마다 바뀐다. 등록을 기다리는 사이 지웠으면 옛것을 다시 적지 않게 견준다 */
export const savedEpoch = (): number => epoch.value;

export function forgetSaved(): void {
  epoch.value = epoch.peek() + 1;
  saved.value = [];
  fromBubble.value = [];
}
