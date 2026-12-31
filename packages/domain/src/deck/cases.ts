/**
 * 챙길 스킬로 카드 찾기(DECK-14): 고른 스킬을 카드 6장으로 얻을 수 있는 경우를 모두 찾는다.
 * 더 챙길 스킬이 남아 있지 않은 스킬 묶음 하나가 경우 하나다(다른 경우에 완전히 포함되면 뺀다).
 * 성능으로 하나를 골라 주지 않는다.
 *
 * 탐색: 같은 캐릭터 카드는 한 덱에 한 장뿐이라 캐릭터를 묶음 하나로 보고, 묶음마다 한 장을 쓰거나
 * 건너뛴다. 쓴 장수가 같은 상태끼리 챙긴 스킬이 포함되면 버려도 결과가 같다(스킬은 늘기만 한다).
 * 상태가 `limit`을 넘으면 많이 챙긴 것만 남기고 `complete: false`로 알린다. 그래도 가장 많이 챙기는 경우는
 * 완전 탐색(cover.ts)으로 따로 찾아 빠지지 않게 한다. 꼭 챙길·포기할 스킬을 정하면 그 안에서도 같다.
 */
import type { TrainingEvent } from '@uma/schema/data';
import { bestCover } from './cover.ts';
import { cardOptions, type CardOption, type EventCard } from './event-options.ts';

/** 덱에 못 쓰는 이유: 인자작 대상과 같은 캐릭터 / 미출시 / R·SR 제외 */
export type CardBlock = 'trainee' | 'unreleased' | 'rarity';

export interface CaseCard extends EventCard {
  id: string;
  characterId: string | null;
  owned: boolean;
  /** 덱에 쓸 수 없는 카드. 못 얻는 스킬의 이유를 알리는 데만 쓴다 */
  blocked?: CardBlock;
}

/** 이 스킬을 주지만 덱에 쓸 수 없는 카드와 이유 */
export interface BlockedCard {
  cardId: string;
  blocked: CardBlock;
}

/** 이유가 섞이면 사용자가 바로 바꿀 수 있는 것부터 */
const BLOCK_ORDER: readonly CardBlock[] = ['rarity', 'trainee', 'unreleased'];

/** 이 스킬을 주지만 덱에 쓸 수 없는 카드들. 첫 카드의 이유를 대표로 보인다 */
export const blockedCards = (cards: readonly CaseCard[], skillId: string): BlockedCard[] =>
  cards
    .flatMap(({ id, blocked, hintSkills, eventSkills }) =>
      blocked && (hintSkills.includes(skillId) || eventSkills.includes(skillId))
        ? [{ cardId: id, blocked }]
        : [],
    )
    .sort((a, b) => BLOCK_ORDER.indexOf(a.blocked) - BLOCK_ORDER.indexOf(b.blocked));

export interface CaseInput {
  cards: readonly CaseCard[];
  /** 카드 id → 이벤트. 자료가 없으면 그 카드의 이벤트 스킬은 "선택지 미확인" */
  events: ReadonlyMap<string, readonly TrainingEvent[]>;
  /** 챙길 스킬(MAX_WANTED개까지) */
  wanted: readonly string[];
  /** 이미 확보한 스킬(인자작 대상 본체) */
  covered?: ReadonlySet<string>;
  /** true면 미보유 카드도 장수 제한 없이 쓴다(출시된 모든 카드) */
  anyCard?: boolean;
  /**
   * 꼭 챙길·포기할 스킬. 한도를 넘어 줄일 때 여기에 맞는 상태부터 남기고, 여기에 맞는 가장 좋은 경우를 꼭 넣는다.
   * `drop`이 있으면 그 스킬 없이 더 늘릴 수 없는 경우도 모두 찾는다.
   * 결과를 거르지는 않는다(`narrowCases`)
   */
  keep?: ReadonlySet<string>;
  drop?: ReadonlySet<string>;
  /** 칸별로 남기는 상태 수 */
  limit?: number;
}

export interface CaseAlternative {
  cardId: string;
  owned: boolean;
  option: CardOption;
}
export interface CaseSlot extends CaseAlternative {
  /** 대여 칸에 두는 카드 */
  rental: boolean;
  /** 이 칸에 바꿔 넣어도 같은 스킬을 챙기는 카드 */
  alternatives: readonly CaseAlternative[];
}

export interface DeckCase {
  /** 챙기는 스킬(입력 순서) */
  skills: readonly string[];
  /** 포기하는 스킬(입력 순서) */
  givenUp: readonly string[];
  /** 필요한 카드(6장 이하). 남는 칸은 아무 카드나 쓸 수 있다 */
  slots: readonly CaseSlot[];
}

export interface CaseResult {
  /** 포기 수가 적은 순. 못 얻는 스킬과 이미 확보한 스킬은 포기에 넣지 않는다 */
  cases: readonly DeckCase[];
  /** false면 후보가 많아 다 찾지 못했다 */
  complete: boolean;
  /** 어떤 경우에도 못 얻는 스킬과, 그 스킬을 주지만 쓸 수 없는 카드 */
  unreachable: readonly {
    skillId: string;
    cards: readonly BlockedCard[];
  }[];
  /** 이미 확보해 찾지 않은 스킬 */
  already: readonly string[];
}

/** 한 번에 고를 수 있는 스킬 수(비트 묶음 두 개) */
export const MAX_WANTED = 60;
const DECK_SIZE = 6;
const WORD = 30;
const DEFAULT_LIMIT = 400;

/** 스킬 묶음을 비트로(30개씩 두 칸) */
interface Bits {
  lo: number;
  hi: number;
}
const includes = (a: Bits, b: Bits) => (a.lo & b.lo) === b.lo && (a.hi & b.hi) === b.hi;
const count32 = (v: number) => {
  let n = 0;
  for (let x = v; x; x &= x - 1) n++;
  return n;
};
const sizeOf = (b: Bits) => count32(b.lo) + count32(b.hi);

interface Mode extends Bits {
  card: CaseCard;
  option: CardOption;
  /** 대여로만 쓸 수 있으면 1 */
  borrowed: 0 | 1;
}

interface State extends Bits {
  size: number;
  mode: Mode | null;
  prev: State | null;
}

/** 후보를 캐릭터별로 묶는다. 묶음 안에서 완전히 포함되는 것은 뺀다 */
function groupModes(modes: readonly Mode[]): Mode[][] {
  const groups = new Map<string, Mode[]>();
  for (const m of modes) {
    const key = m.card.characterId ?? `card:${m.card.id}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const beats = (a: Mode, b: Mode) => a.borrowed <= b.borrowed && includes(a, b);
  const kept = [...groups.values()].map((list) =>
    list.filter((m, i) => !list.some((o, j) => i !== j && beats(o, m) && (!beats(m, o) || j < i))),
  );
  // 묶음 전체가 "늘 같은 스킬을 주는 다른 묶음"에 포함되면 그 묶음으로 바꿔도 되니 뺀다
  const fixed = kept.flatMap((g, i) => (g.length === 1 ? [{ mode: g[0]!, i }] : []));
  return kept.filter(
    (g, i) =>
      !fixed.some(
        (f) =>
          f.i !== i &&
          g.every((m) => beats(f.mode, m)) &&
          !(g.length === 1 && beats(g[0]!, f.mode) && i < f.i),
      ),
  );
}

/** 포함되지 않는 상태만 남기며 넣는다 */
function insert(states: State[], next: State): void {
  if (states.some((s) => includes(s, next))) return;
  let n = 0;
  for (const s of states) if (!includes(next, s)) states[n++] = s;
  states.length = n;
  states.push(next);
}

/** 6장(대여 1장)으로 더 늘릴 수 없는 상태들 */
function search(groups: readonly (readonly Mode[])[], limit: number, keep: Bits, drop: Bits) {
  const common = (a: Bits, b: Bits) => sizeOf({ lo: a.lo & b.lo, hi: a.hi & b.hi });
  const fit = (s: State) => common(s, keep) - common(s, drop);
  // cells[대여로만 쓰는 장수][쓴 장수]
  const cells = [0, 1].map(() => Array.from({ length: DECK_SIZE + 1 }, (): State[] => []));
  cells[0]![0]!.push({ lo: 0, hi: 0, size: 0, mode: null, prev: null });
  let complete = true;
  for (const group of groups)
    // 큰 장수부터: 방금 넣은 상태에 같은 묶음을 또 쓰지 않는다
    for (let used = DECK_SIZE - 1; used >= 0; used--)
      for (const borrowed of [0, 1] as const)
        for (const mode of group) {
          if (borrowed + mode.borrowed > 1) continue;
          const target = cells[borrowed + mode.borrowed]![used + 1]!;
          for (const prev of cells[borrowed]![used]!) {
            if (includes(prev, mode)) continue;
            const bits = { lo: prev.lo | mode.lo, hi: prev.hi | mode.hi };
            insert(target, { ...bits, size: sizeOf(bits), mode, prev });
          }
          if (target.length > limit) {
            target.sort((a, b) => fit(b) - fit(a) || b.size - a.size).length = limit;
            complete = false;
          }
        }
  // 적은 장수부터 넣어 같은 스킬이면 카드를 덜 쓰는 쪽을 남긴다
  const best: State[] = [];
  for (let used = 0; used <= DECK_SIZE; used++)
    for (const row of cells) for (const s of row[used]!) insert(best, s);
  return { states: best.sort((a, b) => b.size - a.size), complete };
}

/** `keep`을 모두 챙기면서 가장 많이 챙기는 상태. 없으면 null */
function bestState(modes: readonly Mode[], keep: Bits): State | null {
  const at = (b: Bits) =>
    Array.from({ length: 2 * WORD }, (_, i) => i).filter((i) =>
      i < WORD ? b.lo & (1 << i) : b.hi & (1 << (i - WORD)),
    );
  const kept = new Set(at(keep));
  const { plays } = bestCover({
    plays: groupModes(modes).flatMap((group, g) =>
      group.map((item) => ({
        item,
        group: String(g),
        borrowed: item.borrowed === 1,
        skills: at(item),
      })),
    ),
    slots: DECK_SIZE,
    rentals: 1,
    // 꼭 챙길 스킬 하나는 나머지를 모두 더한 것보다 앞선다
    first: Array.from({ length: 2 * WORD }, (_, i) => (kept.has(i) ? 2 * WORD : 1)),
  });
  let state: State | null = null;
  for (const { item: mode } of plays) {
    const bits: Bits = { lo: (state?.lo ?? 0) | mode.lo, hi: (state?.hi ?? 0) | mode.hi };
    state = { ...bits, size: sizeOf(bits), mode, prev: state };
  }
  return state && includes(state, keep) ? state : null;
}

/** 같은 스킬을 챙기는 채로 `slot`에 바꿔 넣을 수 있는 카드 */
function alternativesOf(modes: readonly Mode[], deck: readonly Mode[], slot: number, goal: Bits) {
  const others = deck.filter((_, i) => i !== slot);
  const rest = others.reduce<Bits>((n, m) => ({ lo: n.lo | m.lo, hi: n.hi | m.hi }), {
    lo: 0,
    hi: 0,
  });
  const borrowed = others.some((m) => m.borrowed);
  const found = new Map<string, CaseAlternative>();
  for (const m of modes) {
    const { id: cardId, characterId, owned } = m.card;
    if (cardId === deck[slot]!.card.id || found.has(cardId) || (borrowed && m.borrowed)) continue;
    if (!includes({ lo: rest.lo | m.lo, hi: rest.hi | m.hi }, goal)) continue;
    if (
      others.some(
        ({ card }) =>
          card.id === cardId || (characterId !== null && card.characterId === characterId),
      )
    )
      continue;
    found.set(cardId, { cardId, owned, option: m.option });
  }
  return [...found.values()];
}

/** 챙길 스킬로 카드 찾기 */
export function findDeckCases(input: CaseInput): CaseResult {
  const asked = [...new Set(input.wanted)];
  const already = asked.filter((id) => input.covered?.has(id));
  const targets = asked.filter((id) => !input.covered?.has(id));
  if (targets.length > MAX_WANTED)
    throw new RangeError(`챙길 스킬은 ${MAX_WANTED}개까지 고를 수 있습니다`);
  const wanted = new Set(targets);
  const bit = new Map(targets.map((id, i) => [id, i]));
  const bitsOf = (ids: readonly string[]): Bits => {
    const b = { lo: 0, hi: 0 };
    for (const id of ids) {
      const i = bit.get(id)!;
      if (i < WORD) b.lo |= 1 << i;
      else b.hi |= 1 << (i - WORD);
    }
    return b;
  };

  const known = (ids?: ReadonlySet<string>) => bitsOf([...(ids ?? [])].filter((id) => bit.has(id)));

  // 같은 스킬이면 먼저 나온 카드가 남으므로 보유 카드를 앞에 둔다
  const usable = input.cards
    .filter((c) => !c.blocked)
    .sort((a, b) => Number(b.owned) - Number(a.owned));
  const modes = usable.flatMap((card) =>
    cardOptions(card, input.events.get(card.id), wanted).map((option): Mode => ({
      ...bitsOf(option.skills),
      card,
      option,
      borrowed: card.owned || input.anyCard ? 0 : 1,
    })),
  );
  const reachable = new Set(modes.flatMap((m) => m.option.skills));
  const keep = known(new Set([...(input.keep ?? [])].filter((id) => reachable.has(id))));
  const drop = known(input.drop);
  const none: Bits = { lo: 0, hi: 0 };
  const limit = input.limit ?? DEFAULT_LIMIT;
  const isClean = (s: Bits) => !(s.lo & drop.lo) && !(s.hi & drop.hi);
  let states: State[] = [];
  /** 목록에 더한다. 스킬이 모두 들어 있는 것은 빼되, 포기한 스킬이 없는 경우를 있는 경우로 가리지는 않는다 */
  const add = (next: State) => {
    const covers = (a: State, b: State) => includes(a, b) && (isClean(a) || !isClean(b));
    if (states.some((s) => covers(s, next))) return;
    states = [...states.filter((s) => !covers(next, s)), next];
  };
  /** `usable`로 얻는 경우를 더한다. 다 찾았으면 true. 다 찾지 못했으면 가장 많이 챙기는 경우를 따로 찾아 넣는다 */
  const collect = (usable: readonly Mode[]) => {
    const found = search(groupModes(usable), limit, keep, drop);
    found.states.forEach(add);
    if (found.complete) return true;
    const bests = [bestState(usable, none), sizeOf(keep) ? bestState(usable, keep) : null];
    for (const best of bests) if (best) add(best);
    // 모두 챙기는 경우는 다른 경우를 모두 포함하므로 더 찾을 것이 없다
    return bests[0]?.size === new Set(usable.flatMap((m) => m.option.skills)).size;
  };
  const full = collect(modes);
  // 포기할 스킬까지 챙기는 경우에 가려 빠진 것이 있으므로, 그 스킬을 주지 않는 방법만으로도 찾는다
  const complete = !sizeOf(drop) || collect(modes.filter(isClean)) ? full : false;
  states.sort((a, b) => b.size - a.size);

  const cases = states
    .filter((s) => s.size > 0)
    .map((state): DeckCase => {
      const deck: Mode[] = [];
      for (let s: State | null = state; s?.mode; s = s.prev) deck.push(s.mode);
      // 대여 칸: 미보유 카드. 모두 보유면 6장일 때 마지막 카드
      deck.sort((a, b) => Number(b.card.owned) - Number(a.card.owned));
      const last = deck.length - 1;
      const rentalAt = !deck[last]!.card.owned || deck.length === DECK_SIZE ? last : -1;
      const got = new Set(deck.flatMap((m) => m.option.skills));
      return {
        skills: targets.filter((id) => got.has(id)),
        givenUp: targets.filter((id) => reachable.has(id) && !got.has(id)),
        slots: deck.map((m, i) => ({
          cardId: m.card.id,
          owned: m.card.owned,
          option: m.option,
          rental: i === rentalAt,
          alternatives: alternativesOf(modes, deck, i, state),
        })),
      };
    });

  return {
    cases,
    complete,
    unreachable: targets
      .filter((id) => !reachable.has(id))
      .map((skillId) => ({ skillId, cards: blockedCards(input.cards, skillId) })),
    already,
  };
}

/** 스킬마다 `꼭 챙기기`·`포기`로 좁힌다. 이미 확보했거나 못 얻는 스킬은 거르는 데 쓰지 않는다 */
export function narrowCases(
  cases: readonly DeckCase[],
  keep: ReadonlySet<string>,
  drop: ReadonlySet<string>,
): DeckCase[] {
  return cases.filter(
    (c) => !c.givenUp.some((id) => keep.has(id)) && !c.skills.some((id) => drop.has(id)),
  );
}
