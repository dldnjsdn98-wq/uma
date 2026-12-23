/**
 * 이번 턴에 눌러 본 훈련(TRN-13 2단계). 다른 턴의 값이 섞이면 안 된다: 턴이 바뀌거나, 바뀌었을 수 있으면 비운다.
 * 인식 사건(`training-menu`)을 받으면 `noteTrainingMenu`를 부른다(잇는 것은 T03의 사건이 들어온 뒤)
 */
import { effect, signal, untracked } from '@preact/signals';
import type { TrainingMenuRead } from '@uma/domain/training-advice';
import { latestTurn, UNKNOWN_TURN } from '@uma/domain/training';
import { cover, hudRead } from '../frame-watch.ts';
import { activeId, state } from '../state.ts';

export type { TrainingMenuRead };

interface Noted extends TrainingMenuRead {
  /** 받은 때의 턴 */
  turn: number | null;
  /** 받은 때까지 처리한 육성 화면 수. 덮여 있었으면 null */
  frame: number | null;
}

/** 이번 턴에 눌러 본 순서대로(같은 훈련은 나중 값) */
export const menuReads = signal<readonly Noted[]>([]);

const turnNow = () => latestTurn(state.value)?.turn ?? null;

export function noteTrainingMenu(r: TrainingMenuRead): void {
  const { selected, gains, skillPt, failRate } = r;
  const noted: Noted = {
    selected,
    gains: [...gains],
    skillPt,
    failRate,
    turn: untracked(turnNow),
    frame: cover.peek() === 'hud' ? null : hudRead.peek(),
  };
  menuReads.value = [...menuReads.peek().filter((x) => x.selected !== selected), noted];
}

let last: { turn: number | null; frame: number; session: string | null } | null = null;
effect(() => {
  const frame = hudRead.value;
  const session = activeId.value;
  untracked(() => {
    const turn = turnNow();
    const prev = last;
    last = { turn, frame, session };
    // 다른 육성 화면을 보았거나 멈췄거나 끊겼다(`hudRead`), 다른 육성이다
    if (!frame || (prev && prev.session !== session) || turn === UNKNOWN_TURN) {
      menuReads.value = [];
      return;
    }
    if (!prev || prev.turn === turn) return;
    // 새 턴: 그 턴에 받은 것과, 같은 프레임에서 턴 글자보다 먼저 받은 것만 남긴다
    menuReads.value = menuReads
      .peek()
      .filter((x) => x.turn === turn || (x.frame === prev.frame && frame === prev.frame + 1));
  });
});
