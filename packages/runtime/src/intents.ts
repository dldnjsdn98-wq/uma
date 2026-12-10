import { createIntentBus, type IntentBus } from '@uma/core';
import type { IntentMap } from '@uma/schema';

/**
 * 앱 전역 intent 버스. 다른 기능에 요청할 때:
 *   await intents.send('goal.setActive', { goalId })
 * 받는 쪽은 FeatureModule.intents에 처리기를 넣으면 앱이 자동으로 등록한다.
 */
export const intents: IntentBus<IntentMap> = createIntentBus<IntentMap>();
