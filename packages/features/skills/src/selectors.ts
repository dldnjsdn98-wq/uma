/**
 * 스킬 도감이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-skills/selectors`만 import).
 * SKL-03: 현재 목표 기준. 목표가 있으면 필수 = 목표의 필수(adjustments.required), 북마크 = 목표별 북마크.
 * 목표가 없으면 도감의 기본 세트. 필수를 바꾸려면 intent goal.setSkillRequired.
 */
import { computed } from '@preact/signals';
import { activeGoalAdjustments } from '@uma/feature-goal/selectors';
import { persisted } from '@uma/runtime';
import { effectiveMarks, type ActiveGoalMarks } from './marks.ts';
import { prefsStore } from './store.ts';

const prefs = persisted(prefsStore);

/** 현재 목표의 id와 필수·제외(없으면 null) — 이 기능 안에서 쓴다 */
export const activeGoalMarks = computed<ActiveGoalMarks | null>(() => {
  const a = activeGoalAdjustments.value;
  return a
    ? {
        goalId: a.goalId,
        required: a.adjustments.required,
        excluded: a.adjustments.excluded,
      }
    : null;
});

const marks = computed(() => effectiveMarks(prefs.value.value, activeGoalMarks.value));

/** 북마크한 스킬 id(현재 목표 기준) */
export const skillBookmarks = computed<ReadonlySet<string>>(() => new Set(marks.value.bookmarks));
/** 필수 스킬 id(현재 목표 기준. 덱 추천 사전식 최우선 등에 쓰인다) */
export const requiredSkills = computed<ReadonlySet<string>>(() => new Set(marks.value.required));
