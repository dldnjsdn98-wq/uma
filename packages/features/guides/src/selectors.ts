/**
 * 공략 기능이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-guides/selectors`만 import).
 * 공략 데이터는 처음 읽을 때 불러온다(그 전과 실패 시 null).
 */
import { computed } from '@preact/signals';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { guidesLoaded, requestGuides } from './data.ts';
import { guideTargetsFor } from '@uma/domain/guides';

// 순수 계산은 domain/guides에 있다(목표 기능이 이 패키지를 import하지 않고 쓰도록). 여기서는 다시 내보내기만 한다
export {
  CATEGORY_LIMIT,
  expandCategory,
  expandSkillRefs,
  guideTargetsFor,
  hasTargets,
  STAT_KEYS,
} from '@uma/domain/guides';
export type { GuideStatKey, GuideTargets, GuideTargetsOptions } from '@uma/domain/guides';

/**
 * 현재 목표에 맞는 공략 값(스탯·온존 컷·가속 개수·스킬 우선순위). 목표가 없거나 계산 중이거나
 * 맞는 공략이 없으면 null. 공략에 없는 값은 null이므로 각 기능은 그때 기존 계산을 쓴다.
 */
export const activeGuideTargets = computed(() => {
  const profile = activeGoalProfile.value;
  if (!profile) return null;
  const list = guidesLoaded.value;
  if (!list) requestGuides();
  // 목표 프로필로 분류 참조("초반 가속"·"힐 스킬")를 실제 스킬로 펼친다
  return list ? guideTargetsFor(list, profile.goal, { profile }) : null;
});
