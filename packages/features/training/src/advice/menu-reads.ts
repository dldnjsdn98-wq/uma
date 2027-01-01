/**
 * 이번 턴에 눌러 본 훈련(TRN-13 2단계). 다른 턴의 값이 섞이면 안 된다: 턴이 바뀌거나, 바뀌었을 수 있으면 비운다.
 * `state.ts`가 인식 사건(`training-menu`)을 넣고 `advice-state.ts`가 읽는다. 이 파일은 그 둘을 import하지 않는다(고리 방지)
 */
import { computed, effect, signal } from '@preact/signals';
import type { SpecialGains, TrainingMenuRead } from '@uma/domain/training-advice';
import { DEBUT_TURN, UNKNOWN_TURN } from '@uma/domain/training';
import { cover, frameCount, hudRead } from '../frame-watch.ts';

interface Noted extends TrainingMenuRead {
  /** 받은 때의 턴 */
  turn: number | null;
  /** 받은 때까지 처리한 프레임 수(가린 것도 센다). 덮여 있었으면 null */
  frame: number | null;
  /** 이 사건에서 읽은 값만. 앞의 값을 이어 쓰지 않았으면 없음 */
  own?: Values;
}

/** 훈련 하나에서 읽은 값. 안 읽은 칸은 '모름'이라 만들지 않는다 */
type Values = Omit<TrainingMenuRead, 'selected'>;
const valuesOf = (r: TrainingMenuRead): Values => ({
  gains: [...r.gains],
  skillPt: r.skillPt,
  failRate: r.failRate,
  // 얼굴의 서명은 추천에 쓰지 않는다. 여기서 빼면 기록·로그·AI에 보내는 내용까지 가지 않는다(TRN-18)
  ...(r.partners ? { partners: r.partners.map(({ face: _, ...p }) => p) } : {}),
  ...(r.hintButtons ? { hintButtons: r.hintButtons } : {}),
  ...(r.friendshipButtons ? { friendshipButtons: r.friendshipButtons } : {}),
  ...(r.island ? { island: r.island } : {}),
  ...(r.islandSpecial ? { islandSpecial: r.islandSpecial } : {}),
});

type Flag = boolean | null | undefined;
/** 우정의 테두리는 옅어져 '없음'으로 읽힐 때가 있어, 한 번 보았으면 그대로 둔다(D201) */
const glow = (now: Flag, before: Flag) => before || (now ?? before);

type Faces = NonNullable<Values['partners']>;
/**
 * 같은 턴의 같은 훈련이라 얼굴도 같다. 수나 유형이 다르게 읽혔으면 어느 얼굴인지 몰라 잇지 않는다. 덱에 없는 인물은 유형이 모두
 * 같아, 누구인지(`npc`)가 다르면 그 얼굴은 새로 읽은 그대로 둔다: 이으면 이사장에게 다른 인물의 게이지가 붙는다(B10a)
 */
function carryFaces(now: Faces, before: Faces): Faces {
  const same =
    now.length === before.length &&
    now.every((p, k) => p.type == null || before[k]!.type == null || p.type === before[k]!.type);
  if (!same) return now;
  return now.map((p, k) => {
    const was = before[k]!;
    if (p.npc !== was.npc) return p;
    const friendship = glow(p.friendship, was.friendship);
    return {
      type: p.type ?? was.type,
      bond: p.bond ?? was.bond,
      // 빈 게이지는 색이 없는 것이지 못 읽은 것이 아니다
      band: p.band ?? (p.bond === 0 ? null : was.band),
      hint: p.hint ?? was.hint,
      ...(friendship !== undefined ? { friendship } : {}),
      ...(p.npc ? { npc: p.npc } : {}),
    };
  });
}

type Island = NonNullable<Values['island']>;
function carryIsland(now: Island, before: Island): Island {
  const done = now.done ?? before.done;
  // 남은 양은 어디까지인지(goal)와 짝이다. 채웠으면 남은 양이 없다
  const from = now.left == null && !done ? before : now;
  const goal = from.goal ?? (from.left === before.left ? before.goal : undefined) ?? now.goal;
  return {
    gain: now.gain ?? before.gain,
    left: from.left,
    ...(goal !== undefined ? { goal: done ? null : goal } : {}),
    ...(done !== undefined ? { done } : {}),
    evalTurns: now.evalTurns ?? before.evalTurns,
  };
}

type Special = NonNullable<Values['islandSpecial']>;
/** [섬 특훈] 단추는 어느 훈련을 눌러도 같아, 이번 턴에 마지막으로 읽은 것을 잇는다. 상태가 다르게 읽혔으면 나중 값만 쓴다 */
const carrySpecial = (now: Special | undefined, before: Special): Special =>
  !now
    ? before
    : now.state === before.state
      ? { state: now.state, friends: now.friends ?? before.friends, hint: now.hint ?? before.hint }
      : now;

/** 같은 턴에 다시 눌렀는데 가려졌으면 못 읽은 칸만 앞서 읽은 값으로 채운다(D225). 기록(`withMenuRead`)과 같다 */
function carry(own: Values, prev: Values): Values {
  const hints = own.hintButtons?.map((b, k) => b ?? prev.hintButtons?.[k] ?? null);
  const friendly = own.friendshipButtons?.map(
    (b, k) => glow(b, prev.friendshipButtons?.[k]) ?? null,
  );
  const partners =
    own.partners && prev.partners ? carryFaces(own.partners, prev.partners) : own.partners;
  const island = own.island && prev.island ? carryIsland(own.island, prev.island) : own.island;
  return {
    ...prev,
    gains: own.gains.map((g, k) => g ?? prev.gains[k] ?? null),
    skillPt: own.skillPt ?? prev.skillPt,
    failRate: own.failRate ?? prev.failRate,
    ...(partners ? { partners } : {}),
    ...(hints ? { hintButtons: hints } : {}),
    ...(friendly ? { friendshipButtons: friendly } : {}),
    ...(island ? { island } : {}),
  };
}

/** 이번 턴에 눌러 본 순서대로(같은 훈련은 나중 값) */
export const menuReads = signal<readonly Noted[]>([]);

/** 이번 턴에 눌러 본 섬 특훈의 상승량. 훈련과 같은 때에 비운다 */
export const specialGains = signal<
  (SpecialGains & Pick<Noted, 'turn' | 'frame'> & { own: SpecialGains }) | null
>(null);

/** 섬 특훈을 읽음. 같은 턴에 다시 눌렀는데 가려졌으면 못 읽은 칸만 앞의 값으로 채운다 */
export function noteSpecial(r: SpecialGains, turn: number | null): void {
  const prev = specialGains.peek();
  const was = prev?.turn === turn ? prev : null;
  const own: SpecialGains = {
    gains: [...r.gains],
    skillPt: r.skillPt,
    ...(r.buildPt !== undefined ? { buildPt: r.buildPt } : {}),
  };
  specialGains.value = {
    gains: r.gains.map((g, k) => g ?? was?.gains[k] ?? null),
    skillPt: r.skillPt ?? was?.skillPt ?? null,
    buildPt: r.buildPt ?? was?.buildPt ?? null,
    own,
    turn,
    frame: cover.peek() === 'hud' ? null : frameCount(),
  };
}

export function clearTrainingMenu(): void {
  if (specialGains.peek()) specialGains.value = null;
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
  const { selected } = r;
  const own = valuesOf(r);
  const prev = menuReads.peek().find((x) => x.selected === selected && x.turn === turn);
  const special = menuReads
    .peek()
    .findLast((x) => x.turn === turn && x.islandSpecial)?.islandSpecial;
  const noted: Noted = {
    selected,
    ...(prev ? carry(own, valuesOf(prev)) : own),
    ...(special ? { islandSpecial: carrySpecial(own.islandSpecial, special) } : {}),
    // 같은 훈련을 누른 채 단추가 늦게 읽혔다(`carry`는 앞에서 읽은 칸만 잇는다)
    ...(!special && own.islandSpecial ? { islandSpecial: own.islandSpecial } : {}),
    ...(prev || special ? { own } : {}),
    turn,
    frame: cover.peek() === 'hud' ? null : frameCount(),
  };
  menuReads.value = [...menuReads.peek().filter((x) => x.selected !== selected), noted];
}

/** 섬 특훈 단추의 우정 수를 기다리는 시간. 테두리가 없다는 것은 다섯 번(1.5초쯤) 보아야 안다 */
const SPECIAL_WAIT_MS = 4000;
/** 섬 특훈을 할 수 있는데 우정 수를 아직 못 읽은 턴 */
const unreadSpecial = computed(() => {
  const seen = menuReads.value.filter((r) => r.islandSpecial);
  const last = seen.at(-1);
  return last?.islandSpecial?.state === 'ready' &&
    seen.every((r) => r.islandSpecial!.friends == null)
    ? `${last.turn}`
    : null;
});
/** 기다려도 못 읽은 턴 */
const gaveUp = signal<string | null>(null);
effect(() => {
  const turn = unreadSpecial.value;
  if (turn == null) return void (gaveUp.value = null);
  const timer = setTimeout(() => (gaveUp.value = turn), SPECIAL_WAIT_MS);
  return () => clearTimeout(timer);
});
/** 그 수를 읽는 중. 시간이 지나도 못 읽으면 false: 영영 말하지 않는 일이 없게 한다(D387) */
export const specialReading = computed(
  () => unreadSpecial.value != null && gaveUp.value !== unreadSpecial.value,
);

/** 새 턴의 것이었다: 앞 턴에서 이어 쓴 값을 버린다 */
const withoutCarried = ({ selected, turn, frame, own }: Noted & { own: Values }): Noted => ({
  selected,
  ...own,
  turn,
  frame,
});

let last: { turn: number | null; session: string | null } | null = null;
/**
 * 가리지 않은 육성 화면을 처리할 때마다, 그리고 기록이 바뀔 때 부른다. 지난 턴의 값을 지운다.
 * 돌려주는 것: 앞 턴으로 받았지만 이 턴의 것인 훈련
 */
export function settleTrainingMenu(
  turn: number | null,
  session: string | null,
): readonly TrainingMenuRead[] {
  const prev = last;
  last = { turn, session };
  // 다른 육성 화면을 보았거나 멈췄거나 끊겼다(`hudRead`), 다른 육성이다, 시기를 모른다
  if (!hudRead.peek() || (prev && prev.session !== session) || turn === UNKNOWN_TURN) {
    clearTrainingMenu();
    return [];
  }
  if (!prev || prev.turn === turn) return [];
  // 새 턴: 그 턴에 받은 것과, 바로 이 프레임에서 턴 글자보다 먼저 받은 것만 남긴다. 사이에 다른 프레임이 있었으면 지난 턴의
  // 훈련일 수 있다(D249)
  const kept = menuReads
    .peek()
    .filter((x) => x.turn === turn || x.frame === frameCount() - 1)
    .map((x) => (x.turn === turn || !x.own ? x : withoutCarried({ ...x, own: x.own })));
  const special = specialGains.peek();
  if (special && special.turn !== turn)
    specialGains.value =
      special.frame === frameCount() - 1
        ? { ...special.own, own: special.own, turn, frame: special.frame }
        : null;
  // 이 턴의 것으로 밝혀졌으니, 이 턴에 다시 누르면 이어 쓴다
  menuReads.value = kept.map((x) => ({ ...x, turn }));
  return kept.filter((x) => x.turn !== turn);
}
