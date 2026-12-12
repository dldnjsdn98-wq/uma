/**
 * shell이 공개하는 읽기 전용 값. 다른 기능은 `@uma/feature-shell/selectors`만 import할 수 있다.
 */
import { computed } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { settingsStore } from './settings.ts';

const settings = persisted(settingsStore);

/** 앱 설정 전체(읽기 전용) */
export const appSettings = computed(() => settings.value.value);
/** 미출시·출시일 미확인 포함 여부(APP-04) */
export const includeUnreleased = computed(() => settings.value.value.includeUnreleased);
/** 한·일 격차 사용자 보정 날짜 쌍(DOM-08). 미래시 등은 `makeKrEstimator(model, { userAnchors })`에 넘긴다 */
export const krJpUserAnchors = computed(() => settings.value.value.krJpAnchors);
