/** 출주표(사용자가 정한 턴별 레이스). 추천에 쓰는 것은 `training-advice`가 한다 */
import type { RaceEntry } from './session-types.ts';
import { UNKNOWN_TURN } from './turns.ts';

/** 턴마다 하나(뒤의 것), 턴 순. 기록은 느슨하게 저장하므로 모양이 다른 줄은 버린다 */
export function cleanEntries(entries: readonly RaceEntry[]): RaceEntry[] {
  if (!Array.isArray(entries)) return [];
  const byTurn = new Map<number, RaceEntry>();
  for (const e of entries as readonly (Partial<RaceEntry> | null)[]) {
    const { turn, raceId } = e ?? {};
    if (!Number.isInteger(turn) || turn! <= UNKNOWN_TURN || typeof raceId !== 'string' || !raceId)
      continue;
    byTurn.set(turn!, { turn: turn!, raceId });
  }
  return [...byTurn.values()].sort((a, b) => a.turn - b.turn);
}
