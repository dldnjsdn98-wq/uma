/** 이벤트 선택지(TRN-15)가 견주는 우정: 덱의 서포트 가운데 아직 덜 쌓인 이름. 기준은 훈련의 우정 쌓기(`bond.ts`)와 같다 */
import type { TrainingPartner } from '@uma/schema/capture';
import { bondCount } from './bond.ts';
import { BOND_LAST_TURN } from './limits.ts';
import type { TrainingMenuRead } from './types.ts';

type SupportOf = (id: string) => { name: string | null; type: string | null } | undefined;

/** 더 쌓을 것이 없는 얼굴인지. 못 읽었으면 아니다. 쌓는 시기의 첫 턴으로 물어 시기와 관계없이 색만 본다 */
function isFull(read: TrainingMenuRead, face: TrainingPartner): boolean {
  const n = bondCount({ ...read, partners: [face] }, 1);
  return !!n && n.bond === 0 && !n.more;
}

/**
 * 한 턴에 눌러 본 훈련의 얼굴에서 우정이 충분한 것을 아는 카드. 얼굴로는 유형만 알므로, 그 유형의 덱 카드가 모두 나왔고 모두
 * 충분할 때만 안다(한 카드는 한 턴에 훈련 하나에만 나온다). 덱에 모르는 카드가 있으면 그것일 수 있어 알 수 없다
 */
export function fullBonds(
  menus: readonly TrainingMenuRead[],
  deck: readonly (string | null)[],
  support: SupportOf,
): string[] {
  const cards = deck.flatMap((id) => (id ? [{ id, type: support(id)?.type }] : []));
  if (cards.length < deck.length || cards.some((c) => !c.type)) return [];
  const faces = menus.flatMap((read) => (read.partners ?? []).map((face) => ({ read, face })));
  return [...new Set(cards.map((c) => c.type))].flatMap((type) => {
    const mine = cards.filter((c) => c.type === type);
    const seen = faces.filter(({ face }) => face.type === type);
    return seen.length === mine.length && seen.every(({ read, face }) => isFull(read, face))
      ? mine.map((c) => c.id)
      : [];
  });
}

/** 우정을 더 쌓을 서포트의 이름. 쌓는 시기가 지났거나 시기를 모르면 null */
export function openBonds(i: {
  deck: readonly (string | null)[];
  support: SupportOf;
  turn: number | null | undefined;
  /** 이미 충분한 것을 아는 카드 */
  full?: ReadonlySet<string>;
}): ReadonlySet<string> | null {
  if (!i.turn || i.turn > BOND_LAST_TURN) return null;
  return new Set(i.deck.flatMap((id) => (id && !i.full?.has(id) && i.support(id)?.name) || []));
}
