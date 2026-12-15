/**
 * shell이 공개하는 읽기 전용 값. 다른 기능은 `@uma/feature-shell/selectors`만 import할 수 있다.
 */
import { computed } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { calibrateDates, estimateBasis, type EstimateBasis } from '@uma/domain/kr-release';
import type { ServerDates } from '@uma/schema/data';
import { settingsStore } from './settings.ts';
import { krCalibration } from './kr-model.ts';

const settings = persisted(settingsStore);

/** 앱 설정 전체(읽기 전용) */
export const appSettings = computed(() => settings.value.value);
/** 미출시·출시일 미확인 포함 여부(APP-04) */
export const includeUnreleased = computed(() => settings.value.value.includeUnreleased);

/** 한국 서버 일정 보정 계산기(DOM-08). 보정이 없으면 null */
export { krCalibration };

/**
 * 사용자 보정을 반영한 날짜(확정일은 그대로). 시그널을 읽으므로 computed·렌더 안에서 쓰면
 * 보정이 바뀔 때 다시 계산된다. 출시 판정(isListed·releaseStatus)과 예상일 표시에 이 값을 넘긴다.
 */
export function krDates<T extends ServerDates>(dates: T): T {
  return calibrateDates(dates, krCalibration.value);
}

/** 한국 날짜의 근거(툴팁): confirmed 확정 · model 기본 모델 · user 사용자 보정 · none 모름 */
export function krBasis(dates: ServerDates): EstimateBasis {
  return estimateBasis(dates, krCalibration.value);
}
