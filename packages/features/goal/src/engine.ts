/**
 * 현재 목표 → 목표 프로필 계산. 목표나 조정이 바뀌면 다시 계산해 profileState에 넣는다.
 */
import { effect, signal } from '@preact/signals';
import { createLogger } from '@uma/core';
import { buildGoalProfile, type GoalData } from '@uma/domain/goal';
import { guideTargetsFor } from '@uma/domain/guides';
import type { GuideFile } from '@uma/schema/data';
import { persisted } from '@uma/runtime';
import type { Goal } from '@uma/schema/goal';
import { goalData, goalGuides } from './data.ts';
import { profileState } from './state.ts';
import { goalStore } from './store.ts';

const log = createLogger('goal');
const state = persisted(goalStore);

/** 다시 계산 요청(실패 화면의 [다시 시도]) */
const retryTick = signal(0);
export const retryProfile = () => void (retryTick.value += 1);

/** 목표 하나를 계산한다(데이터 로딩 포함) */
export async function computeProfile(goal: Goal) {
  const [data, guides] = await Promise.all([goalData(goal), goalGuides(goal)]);
  return buildWithGuide(goal, data, guides);
}

/**
 * 공략 반영(GOAL-01 공략 프리셋): 먼저 공략 없이 계산한 프로필로 공략의 분류 참조("초반 가속"·"힐 스킬")를
 * 펼쳐 공략 값을 얻고, 그 값(우선순위·accelMin·기준 스태미나)으로 다시 계산한다.
 * 공략 값은 `@uma/domain/guides`로만 읽는다(feature-guides를 import하지 않는다).
 */
export function buildWithGuide(goal: Goal, data: GoalData, guides: readonly GuideFile[]) {
  const first = buildGoalProfile(goal, data);
  if (!first || guides.length === 0) return first;
  const targets = guideTargetsFor(guides, goal, { profile: first });
  if (!targets) return first;
  return buildGoalProfile(goal, { ...data, guide: targets });
}

/** 계산 시작. 해제 함수를 돌려준다 */
export function startEngine(): () => void {
  let run = 0;
  let lastKey = '';
  return effect(() => {
    if (!state.loaded.value) return;
    const s = state.value.value;
    const tick = retryTick.value;
    const goal = s.goals.find((g) => g.id === s.activeId) ?? null;
    const key = goal ? `${tick}:${JSON.stringify({ ...goal, updatedAt: '', createdAt: '' })}` : '';
    if (key === lastKey) return;
    lastKey = key;
    const mine = ++run;
    if (!goal) {
      profileState.value = { status: 'none', profile: null };
      return;
    }
    const prev = profileState.peek();
    profileState.value = { status: 'loading', profile: prev.profile };
    computeProfile(goal).then(
      (profile) => {
        if (mine !== run) return;
        profileState.value = profile
          ? { status: 'ready', profile }
          : { status: 'error', profile: null };
      },
      (e: unknown) => {
        if (mine !== run) return;
        log.warn('목표 프로필 계산 실패', e);
        profileState.value = { status: 'error', profile: null };
      },
    );
  });
}
