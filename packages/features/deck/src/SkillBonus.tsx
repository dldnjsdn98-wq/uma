/** 가진 스킬의 수만큼 강해지는 카드: 무엇이 오르는지와, 본육성 덱에서 나올 수 있는 그 종류의 핵심 스킬 수 */
import { useMemo } from 'preact/hooks';
import { useLoad } from '@uma/runtime';
import { HelpIcon } from '@uma/ui';
import { loadSkillDetails, type DeckData } from './data.ts';
import { mainBonusCount } from './main-skills.ts';
import { m } from './messages.ts';
import type { DesignContext } from './model.ts';

/** 카드 상세에 두는 한 줄. 그런 카드가 아니면 자리도 없다 */
export function SkillBonusLine({
  data,
  cardId,
}: {
  data: Pick<DeckData, 'skillBonus'>;
  cardId: string;
}) {
  const bonus = data.skillBonus.get(cardId);
  return bonus ? <p class="deck-bonus">{m.skillBonus.line(bonus)}</p> : null;
}

function Count({ ctx, cardId }: { ctx: DesignContext; cardId: string }) {
  // 상세는 커서 이런 카드가 있을 때만 읽는다. 못 읽으면 수만 보이지 않는다
  const { data: details } = useLoad(loadSkillDetails);
  const { skill } = ctx.data.skillBonus.get(cardId)!;
  const count = useMemo(
    () => details && mainBonusCount(ctx, skill, details),
    [ctx, skill, details],
  );
  if (count === undefined) return null;
  return (
    <span class="deck-row uma-muted">
      {m.skillBonus.count(skill, count)}
      <HelpIcon>{m.skillBonus.countHelp}</HelpIcon>
    </span>
  );
}

/** 본육성 덱의 칸에 두는 한 줄과 수 */
export function MainSkillBonus(props: { ctx: DesignContext; cardId: string }) {
  if (!props.ctx.data.skillBonus.has(props.cardId)) return null;
  return (
    <div class="deck-section">
      <SkillBonusLine data={props.ctx.data} cardId={props.cardId} />
      <Count key={props.cardId} {...props} />
    </div>
  );
}
