/** 테스트용 합성 카드·상성(실제 데이터 아님) */
import type { CardAptitudes } from '@uma/schema/data';
import { buildAffinityIndex } from '../affinity/index.ts';
import type { LineageCard } from './tree.ts';

const APT: CardAptitudes = {
  turf: 7,
  dirt: 1,
  short: 3,
  mile: 6,
  middle: 7,
  long: 6,
  runner: 2,
  leader: 7,
  betweener: 6,
  chaser: 4,
};
export function card(n: number, patch: Partial<CardAptitudes> = {}): LineageCard {
  return {
    id: String(100000 + n * 100 + 1),
    characterId: String(1000 + n),
    aptitudes: { ...APT, ...patch },
  };
}
/** 캐릭터 1~N, 3인 그룹과 2인 그룹을 규칙적으로 만든다 */
export function makeWorld(n = 16) {
  // 세 장에 하나는 더트 A(기반마 더트 인자용)
  const cards = Array.from({ length: n }, (_, i) => card(i + 1, i % 3 === 2 ? { dirt: 7 } : {}));
  const groups: { id: string; point: number; members: string[] }[] = [];
  let id = 1;
  for (let a = 1; a <= n; a++)
    for (let b = a + 1; b <= n; b++)
      groups.push({
        id: String(id++),
        point: ((a * 7 + b * 3) % 5) + 1,
        members: [String(1000 + a), String(1000 + b)],
      });
  for (let a = 1; a + 2 <= n; a += 2)
    groups.push({
      id: String(id++),
      point: 7,
      members: [String(1000 + a), String(1000 + a + 1), String(1000 + a + 2), '1001'],
    });
  return { cards, affinity: buildAffinityIndex({ items: groups }) };
}
