/**
 * 무인도 건설 계획의 공략을 덱에 맞추기(B11). 공략은 덱마다 다른 편성을 추천 선택의 앞에 조건으로 적는다:
 * '스피드 2·파워 2 덱: …'(그 덱의 편성, 기본 편성 대신)과 '스태미나 카드 없는 덱: …'(기본 편성에 더하는 말)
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
const LESS = new RegExp(`^(${TYPE}) 카드 없는 덱: `);

/** 새 건설 계획을 고르는 때의 공략. 사용자가 더한 기믹은 무엇인지 모른다 */
export const isBuildPlan = (g: Pick<MergedGimmick, 'scenarioId' | 'id' | 'origin'>): boolean =>
  g.scenarioId === 'mujinto' && g.origin !== 'user' && /^plan-\d+$/.test(g.id);

export interface DeckChoices {
  choices: string[];
  /** 어느 덱의 편성인지('스피드 2·파워 2 덱'). 기본 편성이면 null */
  deck: string | null;
}

/**
 * 추천 선택에서 이 덱의 것만 남긴다. 조건보다 많이 넣은 덱(스피드 3·파워 2)은 어느 쪽인지 몰라 둘 다 둔다
 * @param types 서포트 여섯 장의 유형. 하나라도 모르면 null이고, 그때는 모두 둔다
 */
export function deckChoices(
  choices: readonly string[],
  types: readonly SupportType[] | null,
): DeckChoices {
  if (!types) return { choices: [...choices], deck: null };
  const count = (name: string) => types.filter((t) => t === TYPES[name]).length;
  const kept: string[] = [];
  for (const c of choices) {
    const [, need, plan] = OWN.exec(c) ?? [];
    if (need && plan) {
      const diffs = need.split('·').map((x) => {
        const [name, n] = x.split(' ');
        return count(name!) - Number(n);
      });
      if (diffs.every((d) => d === 0)) return { choices: [plan], deck: `${need} 덱` };
      if (diffs.some((d) => d < 0)) continue;
    }
    const less = LESS.exec(c)?.[1];
    if (less && count(less) > 0) continue;
    kept.push(c);
  }
  return { choices: kept, deck: null };
}
