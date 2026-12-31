/**
 * 균형 덱 탐색(DECK-06): 여러 시작점 탐욕 탐색. 현행 balancedDeck과 같은 규칙을 일반화했다.
 * 고정 가중치에서 쓴다. 목표 기반 추천은 핵심 스킬을 가장 많이 챙기는 덱을 보장하는 `bestDeck`을 쓴다.
 *
 * 한 칸씩 고를 때 후보 순서: 미확보 필수 희소도 → 미확보 필수 수 → 가중 합계 → 카드 id.
 *
 * 현행과 다른 점(모두 기본값이면 현행과 같다):
 * - 스킬 가치는 호출자가 정한다(현행 고정 가중치는 weights.ts).
 * - 획득 경로별 계수(routeFactor), 같은 분야 체감(diminishing), 스탯 프로필 보정(statBalance).
 * - 한 카드의 이벤트 선택지가 겹치면(candidate.options) 함께 얻을 수 있는 묶음 하나로만 쓴다.
 * - 보유 카드를 풀돌 대여로 쓰는 경우도 본다(내 돌파 기준에서 대여가 더 나을 때).
 * - 고정 카드(fixed)를 먼저 넣고 나머지를 채운다(수동 지정 덮어쓰기).
 */
import {
  addChoice,
  assignRentals,
  characterTaken,
  evaluate,
  finish,
  isRentable,
  planSearch,
  scarcityOf,
  startDraft,
  type Choice,
  type Draft,
  type Run,
  type SearchPlan,
} from './draft.ts';
import type { DeckCandidate, DeckSearchOptions, DeckSearchResult, DeckSkill } from './types.ts';

/** 대여해서 시작해 볼 보유 카드 수(D325) */
const RENT_STARTS = 6;

/** 고르는 순서: 미확보 필수 희소도 → 미확보 필수 수 → 가중 합계 → 카드 id */
const compareChoices = (a: Choice, b: Choice) =>
  b.scarcity - a.scarcity ||
  b.must - a.must ||
  b.total - a.total ||
  a.row.card.id.localeCompare(b.row.card.id);

/** 평가할 방식: 보유로, 대여로, 둘 다 */
const OWN = [false];
const RENT = [true];
const OWN_OR_RENT = [false, true];

/** 다음 칸에 넣을 가장 좋은 카드. `rentOwned`면 보유 카드를 풀돌 대여로 쓰는 쪽도 보고, `only`가 있으면 그 카드만 본다 */
function bestChoice(
  plan: SearchPlan,
  draft: Draft,
  rentOwned: boolean,
  only: string | null,
): Choice | null {
  const canRent = draft.rentals < plan.rentalSlots;
  let best: Choice | null = null;
  for (const row of plan.pool) {
    const { card } = row;
    if (only !== null && card.id !== only) continue;
    if (!card.owned && !canRent) continue;
    if (characterTaken(draft, card) || draft.chosen.some((c) => c.row.card.id === card.id))
      continue;
    // 내 돌파가 풀돌이 아니면 같은 카드를 풀돌 대여로 쓰는 쪽도 본다
    const ways = !card.owned ? RENT : rentOwned && canRent && isRentable(card) ? OWN_OR_RENT : OWN;
    const [own, rent] = evaluate(plan, draft, row, ways);
    const choice = rent && rent.total > own!.total ? rent : own!;
    if (!best || compareChoices(choice, best) < 0) best = choice;
  }
  return best;
}

/** 고정 카드 다음에 놓을 시작 카드. `rent`면 보유 카드라도 대여로 놓는다 */
interface Seed {
  cardId: string | null;
  rent?: boolean;
}

/** 고정 카드 → 시작 카드(seed) → 가장 좋은 카드 순으로 칸을 채운다 */
function fillDeck(plan: SearchPlan, seed: Seed, rentOwned: boolean): Run {
  const draft = startDraft(plan);
  let start = seed.cardId;
  if (seed.rent) {
    const rows = plan.pool.filter((r) => r.card.id === start);
    const choices = rows.map((r) => evaluate(plan, draft, r, RENT)[0]!);
    addChoice(
      plan,
      draft,
      choices.reduce((a, b) => (compareChoices(b, a) < 0 ? b : a)),
    );
    start = null;
  }
  while (plan.fill && draft.chosen.length < plan.slots) {
    const best = bestChoice(plan, draft, rentOwned, start);
    if (!best) break;
    addChoice(plan, draft, best);
    start = null;
  }
  return { draft, total: draft.chosen.reduce((n, c) => n + c.total, 0) };
}

/** 희소한 필수를 주는 시작 카드 */
function mustSeeds(plan: SearchPlan): Seed[] {
  const scores = new Map<string, number>();
  for (const r of plan.pool) {
    // 본체가 이미 가진 필수는 세지 않는다(D267)
    const s = r.hits
      .filter((h) => h.skill.must && !plan.body.has(h.skill.id))
      .reduce((n, h) => n + scarcityOf(plan, h), 0);
    if (s > (scores.get(r.card.id) ?? 0)) scores.set(r.card.id, s);
  }
  return [...scores]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, plan.mustStarts)
    .map(([cardId]) => ({ cardId }));
}

/**
 * 대여로 놓고 시작할 보유 카드(D325). 내 돌파로는 순위가 낮아 덱에 들지 못하는 카드는 채우는 중에 대여할 차례가 오지 않는다.
 * 대여했을 때 합계가 큰 순으로 고른다
 */
function rentSeeds(plan: SearchPlan): Seed[] {
  const draft = startDraft(plan);
  if (!plan.fill || draft.rentals >= plan.rentalSlots || draft.chosen.length >= plan.slots)
    return [];
  const totals = new Map<string, number>();
  for (const row of plan.pool) {
    const { card } = row;
    if (!isRentable(card) || characterTaken(draft, card)) continue;
    if (draft.chosen.some((c) => c.row.card.id === card.id)) continue;
    const [own, rent] = evaluate(plan, draft, row, OWN_OR_RENT);
    if (rent!.total > own!.total)
      totals.set(card.id, Math.max(rent!.total, totals.get(card.id) ?? 0));
  }
  return [...totals]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, RENT_STARTS)
    .map(([cardId]) => ({ cardId, rent: true }));
}

/** 균형 덱을 찾는다 */
export function balancedDeck(
  candidates: readonly DeckCandidate[],
  skills: readonly DeckSkill[],
  opts: DeckSearchOptions = {},
): DeckSearchResult {
  const plan = planSearch(candidates, skills, opts);
  // 보유 카드 대여는 대여 칸을 써 버리므로, 쓰는 탐색과 안 쓰는 탐색을 둘 다 돌려 나은 쪽을 고른다
  const rentModes = plan.pool.some((r) => isRentable(r.card)) ? [false, true] : [false];
  const seeds: Seed[] = [{ cardId: null }, ...mustSeeds(plan)];
  const runs = [
    ...rentModes.flatMap((rentOwned) => seeds.map((seed) => fillDeck(plan, seed, rentOwned))),
    ...rentSeeds(plan).map((seed) => fillDeck(plan, seed, false)),
  ];
  const covered = ({ draft }: Run) => plan.required.filter((id) => draft.covered.has(id)).length;
  // 필수 확보 → 가중 합계. 같으면 먼저 찾은 것
  const best = runs
    .map((run) => assignRentals(plan, run))
    .reduce((a, b) => ((covered(b) - covered(a) || b.total - a.total) > 0 ? b : a));
  return finish(plan, best);
}
