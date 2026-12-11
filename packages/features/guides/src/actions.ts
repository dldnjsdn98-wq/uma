/**
 * 다른 기능에 보내는 요청(intent만 쓴다, T08 계약): goal.setActive, deck.designFor.
 */
import { intents, navigate } from '@uma/runtime';
import { toast } from '@uma/ui';
import type { GuideDeckPreset } from '@uma/schema/data';
import { ownership } from '@uma/feature-collection/selectors';
import { deckRequest, goalRequest, type GuideItem } from './model.ts';
import { m } from './messages.ts';

export const canSetGoal = () => intents.has('goal.setActive');
/** T07(덱)이 없으면 false — 버튼을 숨긴다 */
export const canDesignDeck = () => intents.has('deck.designFor');

/** 공략으로 목표 전환 + 필수 스킬 지정 */
export async function setGoalFrom(item: GuideItem, name: string): Promise<boolean> {
  try {
    await intents.send('goal.setActive', goalRequest(item, name));
    toast.success(m.actions.goalSet(name), {
      action: { label: m.actions.viewGoal, onClick: () => navigate('/goal') },
    });
    return true;
  } catch {
    toast.error(m.actions.failed);
    return false;
  }
}

/** 목표를 맞춘 뒤 덱 설계로 보낸다(덱은 현재 목표 프로필을 읽는다) */
export async function designDeckFrom(
  item: GuideItem,
  preset: GuideDeckPreset | null,
  name: string,
  fallbackCardId: string | null,
): Promise<void> {
  // 보유는 collection selector로 읽는다(R·SR은 항상 보유)
  const req = deckRequest(item, preset, fallbackCardId, (id) => ownership.hasSupport(id));
  if (!req) return;
  try {
    if (canSetGoal()) await intents.send('goal.setActive', goalRequest(item, name));
    await intents.send('deck.designFor', req);
  } catch {
    toast.error(m.actions.failed);
  }
}
