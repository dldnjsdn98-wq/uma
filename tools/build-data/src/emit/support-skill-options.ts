/** 이벤트 선택지가 부딪치는 서포트의 스킬 묶음: support-skill-options.json (T07 추천 덱 탐색용) */
import * as S from '@uma/schema/data';
import type { Support, SupportSkillOptions, TrainingEvent } from '@uma/schema/data';
import { cardOptions } from '@uma/domain/deck';
import { numericSort } from '../util';
import type { BuildContext } from './context';
import type { KrSupportEvents } from './training-events';

/** 함께 얻을 수 있는 묶음이 하나뿐이면 null. 힌트로도 주는 스킬은 늘 얻으므로 뺀다 */
export function skillOptionsOf(
  card: Pick<Support, 'id' | 'hintSkills' | 'eventSkills'>,
  events: readonly TrainingEvent[] | null,
): SupportSkillOptions | null {
  const hints = new Set(card.hintSkills);
  const options = cardOptions(card, events, new Set([...card.hintSkills, ...card.eventSkills]));
  if (options.length < 2) return null;
  return {
    id: card.id,
    options: options.map((o) => o.skills.filter((id) => !hints.has(id)).sort(numericSort)),
  };
}

/** 이벤트 스킬을 합친 뒤(fillEventSkills)의 서포트로 부른다 */
export function emitSupportSkillOptions(
  { emit }: BuildContext,
  supports: readonly Support[],
  events: KrSupportEvents,
): void {
  const files = [...events.files.values()];
  if (!files.length) return;
  emit('support-skill-options.json', S.SupportSkillOptionsFile, {
    schemaVersion: 1,
    meta: {
      sources: [{ ...files[0]!.meta.sources[0]!, checkedAt: events.checkedAt }],
      notes: [
        '함께 얻을 수 있는 이벤트 스킬 묶음이 둘 이상인 서포트만. 없는 서포트는 이벤트 스킬을 모두 함께 얻는다. 힌트로도 주는 스킬은 뺐다',
      ],
    },
    items: supports.flatMap((s) => skillOptionsOf(s, events.files.get(s.id)?.items ?? null) ?? []),
  });
}
