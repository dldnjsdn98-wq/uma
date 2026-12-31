/**
 * 목표 기반 추천 덱: 핵심 스킬을 가장 많이 챙기는 6장을 찾는다.
 *
 * 견주는 순서: 필수 수 → 공략이 적은 스킬 수 → 핵심 수 → 챙긴 핵심의 가치 합 → 두 장 이상이 주는 핵심의 수
 * → 가중 합계(성능). 앞의 다섯은 완전 탐색(cover.ts)이라 더 나은 덱이 없다(`proven`). 가중 합계는 카드를 놓는 순서에 따라 값이 달라져
 * 상한을 세울 수 없으므로, 앞의 다섯을 지키면서 카드를 한 장씩 바꿔 더 오르지 않을 때까지 올린다.
 */
import { bestCover, type Play } from './cover.ts';
import {
  addChoice,
  assignRentals,
  evaluate,
  finish,
  inSlotOrder,
  isRentable,
  planSearch,
  startDraft,
  type PoolRow,
  type Run,
  type SearchPlan,
} from './draft.ts';
import type { DeckCandidate, DeckSearchOptions, DeckSearchResult, DeckSkill } from './types.ts';

/** 가치 합을 견주는 눈금. 가장 큰 가치를 이 수로 본다 */
const VALUE_STEPS = 10000;
/** 한 칸을 바꿀 때 끝까지 견줄 카드 수 */
const SWAP_TRIES = 3;

/** 견주는 순서를 한 수로 합친 점수. 앞 순서의 1이 뒤 순서를 모두 더한 것보다 크다 */
interface Scale {
  /** 핵심·필수 스킬 id → 번호 */
  at: ReadonlyMap<string, number>;
  first: readonly number[];
  second: readonly number[];
  /** 핵심 하나, 공략 스킬 하나의 점수 */
  perCore: number;
  perGuide: number;
}

function scaleOf(plan: SearchPlan): Scale {
  const required = new Set(plan.required);
  const core = new Map(plan.core.map((s) => [s.id, s.value]));
  const guide = new Set(plan.core.filter((s) => s.guide).map((s) => s.id));
  const ids = [...new Set([...required, ...core.keys()])];
  const top = Math.max(1e-9, ...core.values());
  // 뒤 순서부터: 챙긴 것과 두 장 이상(하나에 1씩, 많으면 스킬 수의 두 배, D449) < 가치 < 핵심 수 < 공략 수 < 필수 수
  const perValue = 2 * ids.length + 1;
  const values = ids.map((id) => Math.round((Math.max(0, core.get(id) ?? 0) / top) * VALUE_STEPS));
  const perCore = perValue * (values.reduce((a, b) => a + b, 0) + 1);
  const perGuide = perCore * (ids.length + 1);
  const perRequired = perGuide * (guide.size + 1);
  return {
    at: new Map(ids.map((id, i) => [id, i])),
    first: ids.map(
      (id, i) =>
        (required.has(id) ? perRequired : 0) +
        (guide.has(id) ? perGuide : 0) +
        (core.has(id) ? perCore : 0) +
        values[i]! * perValue +
        1,
    ),
    second: ids.map(() => 1),
    perCore,
    perGuide,
  };
}

type RowPlay = Play<PoolRow>;

/** 고른 카드들의 점수와, 카드 한 장을 더할 때 오르는 점수 */
function tally({ first, second }: Scale, plays: readonly RowPlay[]) {
  const count = new Map<number, number>();
  const gain = (p: RowPlay) =>
    p.skills.reduce((n, s) => {
      const c = count.get(s) ?? 0;
      return n + (c === 0 ? first[s]! : c === 1 ? second[s]! : 0);
    }, 0);
  let score = 0;
  for (const p of plays) {
    score += gain(p);
    for (const s of p.skills) count.set(s, (count.get(s) ?? 0) + 1);
  }
  return { score, gain };
}

/** 고정 카드 → 나머지를 합계가 큰 카드부터 놓는다 */
function arrange(plan: SearchPlan, fixed: readonly RowPlay[], free: readonly RowPlay[]): Run {
  const draft = startDraft(plan, new Set(fixed.map((p) => p.item)));
  const left = new Set(free);
  while (left.size) {
    let best: { play: RowPlay; choice: ReturnType<typeof evaluate>[number] } | null = null;
    for (const play of left) {
      const choice = evaluate(plan, draft, play.item, [play.borrowed])[0]!;
      if (!best || choice.total > best.choice.total) best = { play, choice };
    }
    addChoice(plan, draft, best!.choice);
    left.delete(best!.play);
  }
  return assignRentals(plan, {
    draft,
    total: draft.chosen.reduce((n, c) => n + c.total, 0),
  });
}

/** 고정 카드를 놓은 뒤 고를 수 있는 것 */
interface Room {
  /** 고정 카드마다 쓸 수 있는 방법 */
  fixed: readonly (readonly RowPlay[])[];
  plays: readonly RowPlay[];
  slots: number;
  rentals: number;
}

interface Deck {
  fixed: readonly RowPlay[];
  free: readonly RowPlay[];
}

/** 한 장을 바꾸거나(같은 카드의 다른 선택지 포함) 빈칸을 채운 덱. 점수가 `score`보다 낮아지는 것은 없다 */
function swaps(plan: SearchPlan, scale: Scale, room: Room, deck: Deck, score: number): Deck[] {
  const out: Deck[] = deck.fixed.flatMap((now, i) =>
    room.fixed[i]!.filter((p) => p !== now)
      .map((p) => ({ ...deck, fixed: deck.fixed.map((x, k) => (k === i ? p : x)) }))
      .filter((d) => tally(scale, [...d.fixed, ...d.free]).score >= score),
  );
  for (let i = 0; i < Math.min(room.slots, deck.free.length + 1); i++) {
    const others = deck.free.filter((_, k) => k !== i);
    const { draft } = arrange(plan, deck.fixed, others);
    const base = tally(scale, [...deck.fixed, ...others]);
    const groups = new Set(others.map((p) => p.group));
    const canRent = others.filter((p) => p.borrowed).length < room.rentals;
    const totalOf = (p: RowPlay) => {
      const ways = p.borrowed
        ? [true]
        : canRent && isRentable(p.item.card)
          ? [false, true]
          : [false];
      return Math.max(...evaluate(plan, draft, p.item, ways).map((c) => c.total));
    };
    out.push(
      ...room.plays
        .filter(
          (p) =>
            p !== deck.free[i] &&
            !groups.has(p.group) &&
            (canRent || !p.borrowed) &&
            base.score + base.gain(p) >= score,
        )
        .map((p) => ({ p, total: totalOf(p) }))
        .sort((a, b) => b.total - a.total)
        .slice(0, SWAP_TRIES)
        .map(({ p }) => ({ ...deck, free: [...others, p] })),
    );
  }
  return out;
}

/** 점수를 지키면서(핵심은 `coreLoss`개까지 덜 챙겨도 됨) 가중 합계를 더 오르지 않을 때까지 올린다 */
function polish(plan: SearchPlan, scale: Scale, room: Room, start: Deck, coreLoss: number): Run {
  const now = tally(scale, [...start.fixed, ...start.free]).score;
  const cores = Math.floor((now % scale.perGuide) / scale.perCore);
  // 덜 챙기기로 하면 필수·공략 수와 핵심 수만 본다
  const score = coreLoss
    ? now - (now % scale.perGuide) + Math.max(0, cores - coreLoss) * scale.perCore
    : now;
  let deck = start;
  let run = arrange(plan, deck.fixed, deck.free);
  for (;;) {
    let better: { deck: Deck; run: Run } | null = null;
    for (const next of swaps(plan, scale, room, deck, score)) {
      const r = arrange(plan, next.fixed, next.free);
      if (r.total > (better?.run ?? run).total + 1e-9) better = { deck: next, run: r };
    }
    if (!better) return run;
    ({ deck, run } = better);
  }
}

/** 핵심 스킬을 가장 많이 챙기는 덱 */
export function bestDeck(
  candidates: readonly DeckCandidate[],
  skills: readonly DeckSkill[],
  opts: DeckSearchOptions = {},
): DeckSearchResult {
  const plan = planSearch(candidates, skills, opts);
  const scale = scaleOf(plan);
  const playOf = (row: PoolRow, borrowed: boolean): RowPlay => ({
    item: row,
    group: row.card.characterId ?? `card:${row.card.id}`,
    borrowed,
    skills: row.hits.flatMap((h) => scale.at.get(h.skill.id) ?? []),
  });
  const placed = startDraft(plan);
  const fixed = placed.chosen.map((c) =>
    plan.fixedRows.get(c.row.card.id)!.map((row) => playOf(row, c.rental)),
  );
  const taken = new Set(fixed.map(([p]) => p!.group));
  const room: Room = {
    fixed,
    plays: plan.pool.map((row) => playOf(row, !row.card.owned)).filter((p) => !taken.has(p.group)),
    slots: plan.fill ? plan.slots - placed.chosen.length : 0,
    rentals: plan.rentalSlots - placed.rentals,
  };
  const { plays, proven } = bestCover({
    ...room,
    first: scale.first,
    second: scale.second,
    budget: opts.budget,
  });
  const start = { fixed: plays.slice(0, fixed.length), free: plays.slice(fixed.length) };
  return finish(
    plan,
    inSlotOrder(plan, polish(plan, scale, room, start, opts.coreLoss ?? 0)),
    proven,
  );
}
