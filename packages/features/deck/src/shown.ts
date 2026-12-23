/** 화면에 보인 인자작 덱 6장을 남기고, 아직 맞는 덱인지 가린다(D113) */
import type { LimitBreak } from '@uma/schema';
import type { GoalProfile } from '@uma/schema/goal';
import { persisted } from '@uma/runtime';
import type { Design, DesignContext } from './model.ts';
import { shownDeckStore, type DeckState } from './store.ts';

export const shownDeck = persisted(shownDeckStore);

export interface DesignInputs {
  state: DeckState;
  profile: GoalProfile;
  /** 보유 SSR → 돌파 */
  ssr: ReadonlyMap<string, LimitBreak>;
  includeUpcoming: boolean;
  skillRequired: ReadonlySet<string>;
  skillBookmarks: ReadonlySet<string>;
}

/**
 * 추천 덱을 바꾸는 사용자 입력(덱 설정·고정, 목표와 조정, 보유·돌파, 필수·북마크)을 글자로 만든다.
 * 날짜와 앱 데이터는 넣지 않는다: 바뀌어도 사용자가 마지막으로 본 덱을 그대로 준다.
 */
export function designKey(i: DesignInputs): string {
  const { goal, adjustments, balance, statProfile, recovery, valuator } = i.profile;
  return JSON.stringify([
    { ...i.state, eventChoices: [] },
    [{ ...goal, name: '' }, adjustments, balance, statProfile.weights],
    [recovery.conserveMode, valuator.id],
    [...i.ssr].sort(([a], [b]) => a.localeCompare(b)),
    i.includeUpcoming,
    [...i.skillRequired].sort(),
    [...i.skillBookmarks].sort(),
  ]);
}

/** 화면에 보인 덱을 남긴다. 저장하지 못하면 육성 도우미가 고정한 카드만 불러온다 */
export function rememberShown(
  ctx: DesignContext,
  ssr: DesignInputs['ssr'],
  design: Pick<Design, 'slots'>,
): void {
  const next = {
    key: designKey({ ...ctx, ssr }),
    slots: design.slots.map((s) => s?.cardId ?? null),
  };
  const cur = shownDeck.value.value;
  if (cur.key === next.key && cur.slots.join() === next.slots.join()) return;
  shownDeck.set(next).catch(() => undefined);
}
