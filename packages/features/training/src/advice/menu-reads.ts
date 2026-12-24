/**
 * 이번 턴에 눌러 본 훈련(TRN-13 2단계). 다른 턴의 값이 섞이면 안 된다: 턴이 바뀌거나, 바뀌었을 수 있으면 비운다.
 * `state.ts`가 인식 사건(`training-menu`)을 넣고 `advice-state.ts`가 읽는다. 이 파일은 그 둘을 import하지 않는다(고리 방지)
 */
import { signal } from '@preact/signals';
import type { TrainingMenuRead } from '@uma/domain/training-advice';
import { DEBUT_TURN, UNKNOWN_TURN } from '@uma/domain/training';
import { cover, hudRead } from '../frame-watch.ts';

interface Noted extends TrainingMenuRead {
  /** 받은 때의 턴 */
  turn: number | null;
  /** 받은 때까지 처리한 육성 화면 수. 덮여 있었으면 null */
  frame: number | null;
  /** 이 사건에 있던 칸만. 이어 쓴 칸이 없으면 없음 */
  own?: Seen;
}

/** 화면이 가려지면 사건에 없는 칸(3단계) */
type Seen = Pick<TrainingMenuRead, 'partners' | 'hintButtons' | 'friendshipButtons' | 'island'>;
const seenOf = ({ partners, hintButtons, friendshipButtons, island }: Seen): Seen => ({
  ...(partners ? { partners } : {}),
  ...(hintButtons ? { hintButtons } : {}),
  ...(friendshipButtons ? { friendshipButtons } : {}),
  ...(island ? { island } : {}),
});
/** 우정의 테두리는 옅어져 '없음'으로 읽힐 때가 있어, 한 번 보았으면 그대로 둔다(D201) */
const glow = (now: boolean | null | undefined, before: boolean | null | undefined) =>
  before || (now ?? before);
/** 같은 턴에 다시 눌렀는데 가려졌으면 앞서 읽은 값을 쓴다 */
function carry(own: Seen, prev: Seen): Seen {
  const hintButtons = own.hintButtons?.map((b, k) => b ?? prev.hintButtons?.[k] ?? null);
  const friendshipButtons = own.friendshipButtons?.map(
    (b, k) => glow(b, prev.friendshipButtons?.[k]) ?? null,
  );
  // 같은 턴의 같은 훈련이라 얼굴도 같다. 유형이 다르게 읽혔으면 어느 얼굴인지 몰라 잇지 않는다
  const before = prev.partners;
  const same =
    before?.length === own.partners?.length &&
    before?.every((p, k) => p.type === own.partners![k]!.type);
  const partners =
    same && own.partners?.map((p, k) => (before![k]!.friendship ? { ...p, friendship: true } : p));
  return {
    ...seenOf(prev),
    ...own,
    ...(hintButtons ? { hintButtons } : {}),
    ...(friendshipButtons ? { friendshipButtons } : {}),
    ...(partners ? { partners } : {}),
  };
}

/** 이번 턴에 눌러 본 순서대로(같은 훈련은 나중 값) */
export const menuReads = signal<readonly Noted[]>([]);

export function clearTrainingMenu(): void {
  if (menuReads.peek().length) menuReads.value = [];
}

/**
 * 패널이 떠 있는 채 훈련 메뉴를 나왔다(D147). 턴을 읽을 수 없으면 턴이 지났을 수 있으므로 비운다. 데뷔 전에는 시기 글자가
 * 늘 같아 남은 턴도 보여야 안다. 읽을 수 있으면 그대로 둔다: 턴이 바뀌었으면 읽은 턴으로 가린다
 */
export function leftTrainingMenu(
  seen: { date: boolean; turns: boolean },
  turn: number | null,
): void {
  const readable = seen.date && (seen.turns || (turn != null && turn >= DEBUT_TURN));
  if (!readable) clearTrainingMenu();
}

/** 훈련 하나를 읽음. turn = 지금 기록의 마지막 턴. 같은 훈련이 다시 오면(못 읽은 칸을 나중에 읽음) 바꾼다 */
export function noteTrainingMenu(r: TrainingMenuRead, turn: number | null): void {
  const { selected, gains, skillPt, failRate } = r;
  const own = seenOf(r);
  const prev = menuReads.peek().find((x) => x.selected === selected && x.turn === turn);
  const noted: Noted = {
    selected,
    gains: [...gains],
    skillPt,
    failRate,
    ...(prev ? { ...carry(own, prev), own } : own),
    turn,
    frame: cover.peek() === 'hud' ? null : hudRead.peek(),
  };
  menuReads.value = [...menuReads.peek().filter((x) => x.selected !== selected), noted];
}

/** 새 턴의 것이었다: 앞 턴에서 이어 쓴 칸을 버린다 */
const withoutCarried = ({
  partners: _p,
  hintButtons: _h,
  friendshipButtons: _f,
  island: _i,
  own,
  ...x
}: Noted): Noted => ({
  ...x,
  ...own,
});

let last: { turn: number | null; frame: number; session: string | null } | null = null;
/**
 * 가리지 않은 육성 화면을 처리할 때마다, 그리고 기록이 바뀔 때 부른다. 지난 턴의 값을 지운다.
 * 돌려주는 것: 앞 턴으로 받았지만 이 턴의 것인 훈련
 */
export function settleTrainingMenu(
  turn: number | null,
  session: string | null,
): readonly TrainingMenuRead[] {
  const frame = hudRead.peek();
  const prev = last;
  last = { turn, frame, session };
  // 다른 육성 화면을 보았거나 멈췄거나 끊겼다(`hudRead`), 다른 육성이다, 시기를 모른다
  if (!frame || (prev && prev.session !== session) || turn === UNKNOWN_TURN) {
    clearTrainingMenu();
    return [];
  }
  if (!prev || prev.turn === turn) return [];
  // 새 턴: 그 턴에 받은 것과, 같은 프레임에서 턴 글자보다 먼저 받은 것만 남긴다
  menuReads.value = menuReads
    .peek()
    .filter((x) => x.turn === turn || (x.frame === prev.frame && frame === prev.frame + 1))
    .map((x) => (x.turn === turn || !x.own ? x : withoutCarried(x)));
  return menuReads.peek().filter((x) => x.turn !== turn);
}
