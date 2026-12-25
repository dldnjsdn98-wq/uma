import type { MissingSkill } from '@uma/domain/runner-analysis';
import type { SkillIndex } from '@uma/domain/skills';
import { Button } from '@uma/ui';
import { canFindCards, findCards } from './actions.ts';
import { m } from './messages.ts';
import { deckTargets } from './model.ts';

/** 빠진 스킬을 덱의 '챙길 스킬로 카드 찾기'에 더하고 그 화면을 연다 */
export function DeckButton({
  missing,
  index,
}: {
  missing: readonly MissingSkill[];
  index: SkillIndex;
}) {
  const ids = deckTargets(missing, index);
  if (ids.length === 0 || !canFindCards()) return null;
  return (
    <Button size="sm" icon="deck" onClick={() => void findCards(ids)}>
      {m.deck.find(ids.length)}
    </Button>
  );
}
