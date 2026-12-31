/** 덱 하나로 얻는 목표 스킬 전부: 주는 카드와 받는 방법 */
import { useMemo } from 'preact/hooks';
import { deckPicks, rowSkills, type EventPick } from '@uma/domain/deck';
import { Badge, Button } from '@uma/ui';
import { cm } from './cases/messages.ts';
import { skillName, supportLabel } from './labels.ts';
import { m } from './messages.ts';
import { pickCards, type Design, type DesignContext } from './model.ts';
import { useSupportEvents } from './useSupportEvents.ts';

/** "이벤트 이름 2. 문구". 고르지 않아도 나오면 자동 */
const pickText = (p: EventPick) =>
  `${p.eventName} ${p.kind === 'choice' ? `${p.choiceIndex + 1}. ${p.label}` : cm.auto}`;

export function DeckSkills({
  ctx,
  design,
  onPick,
}: {
  ctx: DesignContext;
  design: Design;
  onPick: (cardId: string) => void;
}) {
  const { data } = ctx;
  const { events } = useSupportEvents(useMemo(() => pickCards(ctx, design), [ctx, design]));
  const picks = useMemo(
    () => (events ? deckPicks(design.slots, data.catalog.supports, events.byCard) : null),
    [design, data, events],
  );
  /** 스킬 → 주는 덱 카드와 받는 방법 */
  const waysOf = (skillId: string) =>
    design.slots.flatMap((row) => {
      if (!row || !rowSkills(row).includes(skillId)) return [];
      if (data.catalog.support(row.cardId)!.hintSkills.includes(skillId))
        return [{ cardId: row.cardId, how: m.how.hint }];
      const pick = picks?.get(row.cardId)?.find((p) => p.skills.some((s) => s.skillId === skillId));
      return [{ cardId: row.cardId, how: pick ? pickText(pick) : m.how.event }];
    });
  const rankOf = (t: { must: boolean; guide: boolean }) => (t.must ? 0 : t.guide ? 1 : 2);
  const got = design.coverage.targets
    .filter((t) => t.status === 'deck' || t.status === 'body')
    .sort((a, b) => rankOf(a) - rankOf(b));
  return (
    <ul class="deck-lines">
      {got.map((t) => (
        <li key={t.skillId} class="deck-skill">
          <span class="deck-row">
            <span class="uma-strong">{skillName(data, t.skillId)}</span>
            {t.must && <Badge tone="accent">{m.grades.required}</Badge>}
            {t.guide && <Badge icon="map">{m.guideSkill}</Badge>}
            {t.status === 'body' && <Badge>{m.status.body}</Badge>}
          </span>
          <span class="deck-ways deck-names">
            {waysOf(t.skillId).map((w) => (
              <span key={w.cardId} class="deck-row">
                <Button size="sm" variant="ghost" onClick={() => onPick(w.cardId)}>
                  {supportLabel(data, w.cardId)}
                </Button>
                <span class="uma-muted">{w.how}</span>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
