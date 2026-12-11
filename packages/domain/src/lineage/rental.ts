/**
 * 대여 이력(PLN-03). 대여 본체·본체의 부모 2·조부모 4를 트리 잠금으로 바꾼다.
 * 부모 위치 대여 = 최종 육성에서 대여, 조부모 위치 대여 = 이전 부모 육성 단계에서 대여.
 * 확정(7개체 모두 확인) 레코드는 '등록된 완성 개체'로 보고 과거 육성 조건을 검증하지 않는다.
 */
import { isAptitudeKey, type RedFactor } from '../grades/index.ts';
import type { Locks } from './constraints.ts';
import { LineageError } from './errors.ts';
import type { LineageCard } from './tree.ts';

export interface RentalRecord {
  /** 사용 위치 1~6 */
  position: number;
  confirmed: boolean;
  /** [본체, 본체 부모 1·2, 본체 조부모 1-1·1-2·2-1·2-2], 빈칸 '' */
  cards: readonly string[];
  factors: readonly RedFactor[];
  /** 확인한 스킬 이름 */
  skills: readonly (readonly string[])[];
}

export type RentalStatus = 'confirmed' | 'planned';

export interface NormalizedRental {
  position: number;
  branch: 1 | 2;
  /** 직접 육성하는 계통 */
  selfBranch: 1 | 2;
  locks: Locks;
  confirmed: boolean;
  status: RentalStatus;
}

/** 대여 레코드가 잠그는 트리 인덱스 7개 */
export function rentalIndices(position: number): number[] {
  const a = position * 2 + 1;
  const b = a + 1;
  return [position, a, b, a * 2 + 1, a * 2 + 2, b * 2 + 1, b * 2 + 2];
}

export function normalizeRental(
  record: RentalRecord | null | undefined,
  card: (id: string) => LineageCard | undefined,
): NormalizedRental | null {
  if (!record) return null;
  const position = Number(record.position || 2);
  if (![1, 2, 3, 4, 5, 6].includes(position)) throw new LineageError('rental-position');
  const ids = record.cards;
  if (!ids[0]) throw new LineageError('rental-body');
  const indices = rentalIndices(position);
  const locks: Locks = {};
  for (let i = 0; i < Math.min(ids.length, 7); i++) {
    const id = ids[i];
    if (!id) continue;
    if (!card(id)) throw new LineageError('rental-card', { name: id });
    const f = record.factors[i];
    if (!f || !isAptitudeKey(f.type) || ![1, 2, 3].includes(Number(f.stars)))
      throw new LineageError('rental-factor', { index: indices[i] });
    locks[indices[i]!] = {
      cardId: id,
      key: id,
      factor: { type: f.type, stars: Number(f.stars) },
      skills: [...(record.skills[i] ?? [])],
    };
  }
  const char = (id: string | undefined) => (id ? card(id)?.characterId : undefined);
  for (const [k, n] of Object.entries(locks)) {
    const i = Number(k);
    const a = locks[i * 2 + 1];
    const b = locks[i * 2 + 2];
    const c = char(n.cardId);
    if (
      (a && char(a.cardId) === c) ||
      (b && char(b.cardId) === c) ||
      (a && b && char(a.cardId) === char(b.cardId))
    )
      throw new LineageError('rental-duplicate', { index: i });
  }
  const branch: 1 | 2 = position <= 2 ? (position as 1 | 2) : position <= 4 ? 1 : 2;
  const selfBranch: 1 | 2 = position > 2 ? branch : branch === 1 ? 2 : 1;
  const confirmed =
    Boolean(record.confirmed) &&
    ids.length === 7 &&
    ids.every(Boolean) &&
    Object.keys(locks).length === 7;
  return {
    position,
    branch,
    selfBranch,
    locks,
    confirmed,
    status: confirmed ? 'confirmed' : 'planned',
  };
}
