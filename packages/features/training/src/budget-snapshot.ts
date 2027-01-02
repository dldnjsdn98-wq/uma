/** intent training.getBudgetSnapshot(B19)의 처리기. 상태를 읽기만 한다 */
import type { TrainingBudgetSnapshot } from '@uma/schema';
import { loadBase, skills, tiers } from './data.ts';
import { budgetSnapshotNow, settings } from './state.ts';

export async function getBudgetSnapshot(): Promise<TrainingBudgetSnapshot> {
  await loadBase();
  // 스킬 자료가 없으면 힌트를 스킬로 맞추지 못해, 있던 후보가 사라진 것처럼 보인다
  if (!tiers.value || !skills.value) throw new Error('스킬 자료를 읽지 못했어요');
  if (!settings.loaded.value) await settings.reload();
  return budgetSnapshotNow();
}
