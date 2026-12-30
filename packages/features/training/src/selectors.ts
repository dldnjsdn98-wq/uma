/**
 * 육성 도우미가 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-training/selectors`만 import).
 * 저장소만 읽는다: 인식·추천 코드(`state.ts`)를 들여오지 않아 홈이 무거워지지 않는다.
 */
import { computed } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { loadRun, readRun, type CurrentRun } from './current-run.ts';
import { settingsStore } from './store.ts';

export { currentRunOf, type CurrentRun } from './current-run.ts';

/**
 * 지금 연 기록의 하던 육성. 없거나 끝냈으면 null, 아직 읽지 못했으면 undefined.
 * 육성 도우미가 없는 웹판에서는 읽지 않는다(부르는 쪽이 `platform.has('overlayWindow')`를 먼저 본다).
 */
export const currentRun = computed<CurrentRun | null | undefined>(() => {
  const settings = persisted(settingsStore);
  if (!settings.loaded.value) return undefined;
  const id = settings.value.value.activeId;
  if (!id) return null;
  const got = readRun.value;
  if (got?.id === id) return got.run;
  loadRun(id);
  return undefined;
});
