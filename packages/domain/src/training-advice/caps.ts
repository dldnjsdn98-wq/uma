/** 스탯의 상한(T31). 모르는 칸은 상한이 없는 것처럼 센다: 상한 때문에 틀린 추천이 새로 생기지 않게 한다 */
import type { AdviceTurn } from './types.ts';

/** 칸마다 상한까지 남은 양(`STAT_KEYS` 순). 모르면 null. 스탯보다 작은 상한은 잘못 읽은 것이다 */
export const statRoom = (
  t: Pick<AdviceTurn, 'stats' | 'statCaps'> | null | undefined,
): (number | null)[] =>
  (t?.stats ?? []).map((value, k) => {
    const cap = t?.statCaps?.[k];
    return value == null || cap == null || cap < value ? null : cap - value;
  });

/** 칸마다 상한에 걸려 오르지 않는 양 */
export const overCap = (gains: readonly (number | null)[], room: readonly (number | null)[]) =>
  gains.map((g, k) => Math.max(0, (g ?? 0) - (room[k] ?? Infinity)));
