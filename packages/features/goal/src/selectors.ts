/**
 * 목표 기능이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-goal/selectors`만 import).
 * 목표를 바꾸려면 intent `goal.setActive`를 보낸다.
 */
import { computed } from '@preact/signals';
import { persisted, todayKst } from '@uma/runtime';
import type { GoalAdjustments, GoalProfile } from '@uma/schema/goal';
import { raceEnded } from './model.ts';
import { profileState, type ProfileStatus } from './state.ts';
import { goalStore } from './store.ts';

const state = persisted(goalStore);

/**
 * 현재 목표 프로필(GOAL-03). 목표가 없거나 다른 목표로 바꾼 직후(새 목표 계산 중)면 null.
 * 같은 목표를 다시 계산하는 동안은 이전 프로필을 준다(상태는 goalProfileStatus = 'loading').
 * 목표·조정·데이터가 바뀌면 다시 계산된다. 형식은 `@uma/schema/goal`의 GoalProfile(schemaVersion 1).
 */
export const activeGoalProfile = computed<GoalProfile | null>(() => {
  const s = profileState.value;
  const id = state.value.value.activeId;
  // 전환 직후 이전 목표의 프로필을 내보내지 않는다
  return s.profile && s.profile.goal.id === id ? s.profile : null;
});

/** 프로필 계산 상태: none(목표 없음)·loading·ready·error */
export const goalProfileStatus = computed<ProfileStatus>(() =>
  state.value.value.activeId == null ? 'none' : profileState.value.status,
);

/**
 * 현재 목표의 대회가 끝났는지(한국 서버 종료일이 오늘(KST)보다 앞). 자정이 지나면 바뀐다.
 * 목표가 없거나 아직 계산 중이면 null. 날짜가 없는 목표(레이스·직접 입력)는 false.
 */
export const activeGoalEnded = computed<boolean | null>(() => {
  const p = activeGoalProfile.value;
  return p ? raceEnded(p.race, todayKst.value) : null;
});

/** 저장된 목표 목록(이름·id만, 전환 메뉴용) */
export const goalList = computed<readonly { id: string; name: string; active: boolean }[]>(() => {
  const s = state.value.value;
  return s.goals.map((g) => ({ id: g.id, name: g.name, active: g.id === s.activeId }));
});

/**
 * 현재 목표의 id와 사용자 조정(필수·제외·가중치). 목표가 없으면 null.
 * 프로필 계산을 기다리지 않고 저장값을 바로 읽는다(SKL-03: 도감의 필수 표시·덱의 필수).
 */
export const activeGoalAdjustments = computed<{
  goalId: string;
  adjustments: GoalAdjustments;
} | null>(() => {
  const s = state.value.value;
  const g = s.goals.find((x) => x.id === s.activeId);
  return g ? { goalId: g.id, adjustments: g.adjustments } : null;
});
