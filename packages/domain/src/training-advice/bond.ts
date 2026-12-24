/**
 * 우정(TRN-13 3단계): 눌러 본 훈련에 있는 서포트의 게이지. 색으로만 판단한다. 길이는 몇쯤 어긋날 수 있어 80 근처에서
 * 틀리므로 쓰지 않는다. 색을 모르면 우정 훈련이라고도, 쌓을 서포트라고도 하지 않는다
 */
import type { TrainingPartner } from '@uma/schema/capture';
import { BOND_LAST_TURN, FRIENDSHIP_BANDS } from './limits.ts';
import type { TrainingMenuRead } from './types.ts';

export interface BondCount {
  friendship: number;
  bond: number;
  bondMore: boolean;
}

/** 빈 게이지는 색이 없지만 주황이 아닌 것은 확실하다 */
const low = (p: TrainingPartner) => p.band === 'blue' || p.band === 'green' || p.bond === 0;
const unknown = (p: TrainingPartner) => p.band == null && p.bond !== 0;

/** @param turn 시기를 모르면(0) 쌓을 서포트는 세지 않는다 */
export function bondCount(read: TrainingMenuRead, turn: number): BondCount | null {
  if (!read.partners) return null;
  // 유형 표시가 없는 얼굴은 덱의 서포트인지 알 수 없다
  const mine = read.partners.filter((p) => p.type !== 'none');
  const building = turn > 0 && turn <= BOND_LAST_TURN;
  const bond = building ? mine.filter(low).length : 0;
  return {
    friendship: mine.filter((p) => p.type === read.selected && FRIENDSHIP_BANDS.includes(p.band))
      .length,
    bond,
    bondMore: bond > 0 && mine.some(unknown),
  };
}
