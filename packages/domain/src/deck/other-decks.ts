/**
 * 추천 덱과 다른 선택을 하는 덱(DECK 추천 여러 개). 추천이 놓친 핵심 스킬 하나를 꼭 넣고 다시 찾은 가장 좋은 덱들이다.
 */
import { bestDeck } from './best-deck.ts';
import { rowSkills, type DeckSearch } from './design.ts';
import type { DeckSearchResult } from './types.ts';

/** 추천보다 핵심을 몇 개까지 덜 챙기는 덱을 보일지 */
export const CORE_LOSS = 2;
/** 성능이 이만큼은 좋아져야 핵심을 덜 챙기는 덱을 보인다 */
const BETTER = 1.02;

/** 카드 6장과, 카드마다 세는 스킬 */
export interface OtherDeck {
  slots: readonly ({ cardId: string; skills: readonly string[] } | null)[];
}

const minus = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  [...a].filter((x) => !b.has(x)).length;

/**
 * `first`(같은 입력의 추천 덱)와 챙기는 핵심이 다른 덱을 `max`개까지. 필수 수는 같고 핵심 수는 `CORE_LOSS`개까지 적다.
 * 그 안에서 성능이 더 좋은 덱이 있으면 하나를 맨 앞에 두고, 나머지는 서로 많이 다른 것부터 준다.
 * 나머지에는 챙기는 핵심이 다른 덱에 모두 들어 있는 덱을 넣지 않는다
 */
export function otherDecks(
  { candidates, skills, options }: DeckSearch,
  first: DeckSearchResult,
  max = 3,
): OtherDeck[] {
  const targets = skills.filter((s) => s.core && !options.covered?.includes(s.id));
  const coreOf = (r: DeckSearchResult) =>
    new Set(targets.flatMap((s) => (r.covered.has(s.id) ? [s.id] : [])));
  const mine = coreOf(first);
  const usable = new Set(candidates.flatMap((c) => c.skills.map((s) => s.id)));
  const found: { deck: DeckSearchResult; core: ReadonlySet<string> }[] = [];
  for (const { id } of targets) {
    if (mine.has(id) || !usable.has(id)) continue;
    const deck = bestDeck(
      candidates,
      skills.map((s) => (s.id === id ? { ...s, must: true } : s)),
      options,
    );
    const got = coreOf(deck);
    if (!got.has(id) || got.size < mine.size - CORE_LOSS) continue;
    if (first.required.some((x) => first.covered.has(x) && !deck.covered.has(x))) continue;
    if (found.some((f) => minus(got, f.core) === 0)) continue;
    found.push({ deck, core: got });
  }
  // 나중에 찾은 덱에 모두 들어 있는 것도 뺀다
  let left = found.filter((f) => !found.some((g) => g !== f && minus(f.core, g.core) === 0));
  const picked: ReadonlySet<string>[] = [mine];
  const out: OtherDeck[] = [];
  const add = ({ deck, core }: (typeof found)[number]) => {
    picked.push(core);
    out.push({ slots: deck.slots.map((r) => r && { cardId: r.cardId, skills: rowSkills(r) }) });
  };
  const strong = bestDeck(candidates, skills, { ...options, coreLoss: CORE_LOSS });
  const core = coreOf(strong);
  if (max > 0 && strong.total > first.total * BETTER && minus(mine, core) > 0) {
    add({ deck: strong, core });
    left = left.filter((f) => minus(f.core, core) > 0);
  }
  while (left.length && out.length < max) {
    const far = (c: ReadonlySet<string>) =>
      Math.min(...picked.map((p) => minus(c, p) + minus(p, c)));
    const best = left.reduce((a, b) => (far(b.core) > far(a.core) ? b : a));
    left = left.filter((x) => x !== best);
    add(best);
  }
  return out;
}
