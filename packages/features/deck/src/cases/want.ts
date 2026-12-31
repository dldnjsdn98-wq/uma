/** intent `deck.wantSkills`: 다른 기능이 넘긴 스킬을 챙길 스킬에 더한다(RUN-03) */
import type { IntentPayload, IntentResult } from '@uma/schema';
import { MAX_WANTED } from '@uma/domain/deck';
import type { SkillIndex } from '@uma/domain/skills';
import { navigate } from '@uma/runtime';
import { toast } from '@uma/ui';
import { deckState, updateDeck } from '../actions.ts';
import { loadDeckData } from '../data.ts';
import { deckTab, openCases } from '../view.ts';
import { cm } from './messages.ts';

/** 흰 인자나 서포트 카드로 얻을 수 있는 스킬인지 */
export function canWant(index: Pick<SkillIndex, 'byId'>, id: string): boolean {
  const s = index.byId(id);
  return (
    !!s?.localized && (s.factorEligible || s.hintSupports.length > 0 || s.eventSupports.length > 0)
  );
}

export async function handleWantSkills({
  skillIds,
}: IntentPayload<'deck.wantSkills'>): Promise<IntentResult<'deck.wantSkills'>> {
  const [{ index }] = await Promise.all([loadDeckData(), deckState.reload()]);
  const asked = [...new Set(skillIds)];
  const unknown = asked.filter((id) => !canWant(index, id));
  const { required } = deckState.value.value;
  const fresh = asked.filter((id) => !unknown.includes(id) && !required.includes(id));
  const adding = fresh.slice(0, Math.max(0, MAX_WANTED - required.length));
  if (adding.length > 0) await updateDeck({ required: [...required, ...adding] });
  const left = fresh.length - adding.length;
  if (left > 0) toast.show(cm.notAdded(MAX_WANTED, left), { tone: 'warning' });
  deckTab.value = 'factor';
  openCases.value = true;
  navigate('/deck');
  return { added: adding.length, unknown };
}
