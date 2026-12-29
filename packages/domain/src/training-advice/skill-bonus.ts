/**
 * 배운 스킬의 수만큼 강해지는 서포트(support-skill-bonus.json): 어차피 살 핵심 스킬 가운데 먼저 배우면 이득인 것(사용자 요청 2026-12-29).
 * 살 것을 바꾸거나 늘리지 않고, 배우는 순서만 말한다
 */
import type { SkillIndex } from '../skills/index.ts';
import { countBonusSkills } from '../support-perf/index.ts';
import type { SkillDetail, SupportSkillBonus } from '@uma/schema/data';

export interface SkillBonusInput {
  /** 덱에 있는 그런 카드(덱 순서) */
  cards: readonly SupportSkillBonus[];
  index: Pick<SkillIndex, 'byId' | 'upper'>;
  detailOf: (id: string) => Pick<SkillDetail, 'groups'> | undefined;
}

export interface SkillBonusAdvice {
  card: SupportSkillBonus;
  /** 먼저 배울 스킬(id). 살 수 있는 핵심 스킬 가운데 이 카드가 확실히 세는 것 */
  skillIds: string[];
  /** 배운 그 종류의 스킬(읽은 것만). more = 세는지 모르는 것을 뺐음. 배운 스킬을 읽은 적이 없으면 null */
  learned: { count: number; more: boolean } | null;
}

/**
 * @param buyable 지금 함께 살 수 있는 핵심 스킬(필수 먼저)
 * @param learned 배운 스킬(하위 단계까지. 진화한 스킬의 진화 전 스킬은 뺀다: 카드가 세는지 모른다)
 * @param lower 함께 배우는 하위 단계
 */
export function skillBonusFor(
  { cards, index, detailOf }: SkillBonusInput,
  buyable: readonly string[],
  learned: ReadonlySet<string>,
  lower: (id: string) => readonly string[],
): SkillBonusAdvice | null {
  for (const card of cards) {
    const count = (ids: Iterable<string>) => countBonusSkills(ids, card.skill, index, detailOf);
    const now = count(learned);
    // 더 배워도 오르지 않는다
    if (now.count >= card.maxSkills) continue;
    // 배운 스킬과 같은 계열이면 수가 늘지 않는다
    const skillIds = buyable
      .filter((id) => count([...learned, id, ...lower(id)]).count > now.count)
      .slice(0, card.maxSkills - now.count);
    if (skillIds.length)
      return {
        card,
        skillIds,
        learned: learned.size ? { count: now.count, more: now.unsure > 0 } : null,
      };
  }
  return null;
}
