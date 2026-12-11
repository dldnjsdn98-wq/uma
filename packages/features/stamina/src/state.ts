import { signal } from '@preact/signals';

/** intent `stamina.open { fromGoal }`로 열렸을 때 목표 값을 한 번 채운다 */
export const pendingGoalFill = signal(false);
