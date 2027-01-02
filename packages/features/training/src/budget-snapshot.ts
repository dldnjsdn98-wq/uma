/** intent training.getBudgetSnapshot(B19)의 처리기. 상태를 읽기만 한다 */
import { computed, effect } from '@preact/signals';
import { budgetSnapshotOf } from '@uma/domain/training';
import { persisted } from '@uma/runtime';
import type { TrainingBudgetSnapshot } from '@uma/schema';
import { loadBase, skills, tiers } from './data.ts';
import { activeId, activeLog, ptSpent, state } from './state.ts';
import { settingsStore } from './store.ts';

const settings = persisted(settingsStore);

/** 연 기록이 바뀐 횟수. A → B → A로 돌아와도 커진다 */
let generation = 0;
effect(() => {
  void activeId.value;
  generation++;
});

const values = computed(() =>
  budgetSnapshotOf({
    state: activeId.value ? state.value : null,
    log: activeLog.value,
    skills: skills.value,
    tiers: tiers.value,
    ptSpent: ptSpent.value,
  }),
);

let revision = 0;
let last = '';

export async function getBudgetSnapshot(): Promise<TrainingBudgetSnapshot> {
  await loadBase();
  // 스킬 자료가 없으면 힌트를 스킬로 맞추지 못해, 있던 후보가 사라진 것처럼 보인다
  if (!tiers.value || !skills.value) throw new Error('스킬 자료를 읽지 못했어요');
  if (!settings.loaded.value) await settings.reload();
  const now = values.value;
  // 앱을 켠 직후: 이어서 할 기록을 아직 여는 중이면 없는 것이 아니다
  const opening = !activeId.value && !!settings.value.value.activeId;
  const content = {
    activeId: activeId.value,
    ...now,
    ...(opening ? { ptState: 'pending' as const } : {}),
  };
  const key = JSON.stringify(content);
  if (key !== last) {
    last = key;
    revision++;
  }
  return { version: 1, generation, revision, ...content };
}
