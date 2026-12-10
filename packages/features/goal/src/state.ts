/**
 * 계산된 목표 프로필(내부 시그널). 밖에는 selectors.ts의 읽기 전용 값으로만 공개한다.
 * 계산은 engine.ts가 기능 setup에서 시작한다(goal 기능이 등록되지 않으면 계속 null).
 */
import { signal } from '@preact/signals';
import type { GoalProfile } from '@uma/schema/goal';

export type ProfileStatus = 'none' | 'loading' | 'ready' | 'error';

export const profileState = signal<{ status: ProfileStatus; profile: GoalProfile | null }>({
  status: 'none',
  profile: null,
});
