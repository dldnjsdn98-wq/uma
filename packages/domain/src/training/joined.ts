/** 진행 중인 육성을 이어받은 기록인지(TRN-18, T29). 이어받았으면 그 전에 지나간 이벤트와 힌트를 모른다 */
import type { TrainingState } from './session-types.ts';
import { UNKNOWN_TURN } from './turns.ts';

/** 처음부터 본 것으로 치는 첫 턴. 첫 턴은 남은 턴을 못 읽어 빠지는 일이 있다(D106) */
export const FROM_START = 2;

/**
 * 이어받은 턴. 처음부터 본 육성이거나 아직 모르면 null이고, 그때는 모든 것이 전과 같다.
 * - 시작 화면을 보았으면 처음부터 본 것이다
 * - 화면에서 시기를 읽은 턴만 본다. 짐작한 턴과 사용자가 값을 적기만 한 턴은 뺀다. 잘못 읽었다 고쳐져 더 이른 턴이 생기면 그 턴이다
 * - 처음부터 보다가 끊긴 것은 이어받은 것이 아니다. 이어받은 뒤에 끊겼다 다시 연결하면 처음 이어받은 턴 그대로다
 */
export function joinedAt(state: Pick<TrainingState, 'turns' | 'startSeen'>): number | null {
  if (state.startSeen) return null;
  const first = state.turns.find((t) => t.turn !== UNKNOWN_TURN && t.dateText && !t.guessed);
  return first && first.turn > FROM_START ? first.turn : null;
}
