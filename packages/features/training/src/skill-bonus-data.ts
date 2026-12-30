/** 배운 스킬의 수만큼 강해지는 카드의 자료. `data.ts`가 읽어 넣는다. 못 읽으면 null이고 그 말을 하지 않을 뿐이다 */
import { signal } from '@preact/signals';
import type { SkillBonusInput } from '@uma/domain/training-advice';
import type { SupportSkillBonus } from '@uma/schema/data';

export const skillBonusData = signal<
  (Omit<SkillBonusInput, 'cards'> & { byCard: ReadonlyMap<string, SupportSkillBonus> }) | null
>(null);

/** 덱에 있는 그런 카드만 */
export function skillBonusOf(supports: readonly (string | null)[]): SkillBonusInput | null {
  const data = skillBonusData.value;
  if (!data) return null;
  const { byCard, index, detailOf } = data;
  return { cards: supports.flatMap((id) => (id && byCard.get(id)) || []), index, detailOf };
}
