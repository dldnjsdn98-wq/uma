/**
 * 무인도 건설 계획의 공략을 덱에 맞추기(B11). 공략은 덱마다 다른 편성을 추천 선택의 앞에 조건으로 적는다:
 * '스피드 2·파워 2 덱: …'과 '스태미나 카드 없는 덱: …'. 맞는 덱에는 기본 편성 대신 그 편성만 보인다.
 * '33551(선바다): …'은 다르다: 스피드 2장 덱에 원래 추천과 함께 보여 사용자가 고른다
 */
import type { SupportType } from '@uma/schema/data';
import type { MergedGimmick } from './gimmicks.ts';

const TYPES: Readonly<Record<string, SupportType>> = {
  스피드: 'speed',
  스태미나: 'stamina',
  파워: 'power',
  근성: 'guts',
  지능: 'wit',
};
const TYPE = `(?:${Object.keys(TYPES).join('|')})`;
const OWN = new RegExp(`^(${TYPE} \\d(?:·${TYPE} \\d)*) 덱: (.+)$`);
const LESS = new RegExp(`^(${TYPE}) 카드 없는 덱: (.+)$`);
/** 스피드 2장 덱이 고를 수 있는 다른 길. 계획마다 같은 길을 따라가도록 이름표를 글에 남긴다 */
const SPEED_2_ROUTE = /^33551\(선바다\): /;

/** 새 건설 계획을 고르는 때의 공략. 사용자가 더한 기믹은 무엇인지 모른다 */
export const isBuildPlan = (g: Pick<MergedGimmick, 'scenarioId' | 'id' | 'origin'>): boolean =>
  g.scenarioId === 'mujinto' && g.origin !== 'user' && /^plan-\d+$/.test(g.id);

export interface DeckChoices {
  choices: string[];
  /** 어느 덱의 편성인지('스피드 2·파워 2 덱', '스태미나 카드 없는 덱'). 기본 편성이면 null */
  deck: string | null;
}

/**
 * 추천 선택에서 이 덱의 것만 남긴다. 장수까지 맞는 편성이 먼저고, 그다음이 카드가 없는 덱의 편성이다.
 * 조건보다 많이 넣은 덱(스피드 3·파워 2)은 어느 쪽인지 몰라 기본 편성과 둘 다 둔다. 스태미나 카드가 없으면 빼 둔다:
 * 다음 계획부터 '스태미나 카드 없는 덱'의 편성을 따르므로, 앞 계획에서 다른 길로 가면 시설 레벨이 모자란다.
 * 33551(선바다)은 스피드가 꼭 2장인 덱에만, 남은 추천의 뒤에 둔다
 * @param types 서포트 여섯 장의 유형. 하나라도 모르면 null이고, 그때는 모두 둔다
 */
export function deckChoices(
  choices: readonly string[],
  types: readonly SupportType[] | null,
): DeckChoices {
  if (!types) return { choices: [...choices], deck: null };
  const count = (name: string) => types.filter((t) => t === TYPES[name]).length;
  const isRoute = (c: string) => SPEED_2_ROUTE.test(c);
  const own = ownChoices(
    choices.filter((c) => !isRoute(c)),
    count,
  );
  return count('스피드') === 2
    ? { ...own, choices: [...own.choices, ...choices.filter(isRoute)] }
    : own;
}

/** 덱의 조건이 적힌 추천 가운데 이 덱의 것 */
function ownChoices(choices: readonly string[], count: (name: string) => number): DeckChoices {
  const kept: string[] = [];
  let without: DeckChoices | null = null;
  for (const c of choices) {
    const [, need, plan] = OWN.exec(c) ?? [];
    if (need && plan) {
      const diffs = need.split('·').map((x) => {
        const [name, n] = x.split(' ');
        return count(name!) - Number(n);
      });
      if (diffs.every((d) => d === 0)) return { choices: [plan], deck: `${need} 덱` };
      if (diffs.some((d) => d < 0) || count('스태미나') === 0) continue;
    }
    const [, less, lessPlan] = LESS.exec(c) ?? [];
    if (less && lessPlan) {
      if (count(less) === 0) without ??= { choices: [lessPlan], deck: `${less} 카드 없는 덱` };
      continue;
    }
    kept.push(c);
  }
  return without ?? { choices: kept, deck: null };
}
