/**
 * 현재 목표 → 목표 프로필 계산. 목표나 조정이 바뀌면 다시 계산해 profileState에 넣는다.
 */
import { effect, signal } from '@preact/signals';
import { createLogger } from '@uma/core';
import { buildGoalProfile } from '@uma/domain/goal';
import { persisted } from '@uma/runtime';
import type { Goal } from '@uma/schema/goal';
import { goalData } from './data.ts';
import { profileState } from './state.ts';
import { goalStore } from './store.ts';

const log = createLogger('goal');
const state = persisted(goalStore);

/** 다시 계산 요청(실패 화면의 [다시 시도]) */
const retryTick = signal(0);
export const retryProfile = () => void (retryTick.value += 1);

/** 목표 하나를 계산한다(데이터 로딩 포함) */
export async function computeProfile(goal: Goal) {
  return buildGoalProfile(goal, await goalData(goal));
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
