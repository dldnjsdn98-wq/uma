/**
 * 격차 모델 + 사용자 보정을 앱 전체에 공개하는 시그널(selectors.ts가 다시 내보낸다).
 * 기본 모델(kr-jp-offset.json)은 보정이 있을 때만 불러온다.
 */
import { computed, effect, signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl } from '@uma/data';
import { makeKrCalibration, type KrCalibration, type OffsetModel } from '@uma/domain/kr-release';
import { DATA_BASE, persisted } from '@uma/runtime';
import { krCalibrationStore } from './kr-calibration.ts';

const store = persisted(krCalibrationStore);

/** 기본 격차 모델(불러오기 전 null) */
export const krBaseModel = signal<OffsetModel | null>(null);
let loading: Promise<void> | null = null;

/** 기본 모델을 한 번 불러온다(설정 화면·보정이 있을 때). 실패하면 다음에 다시 시도한다 */
export function loadKrBaseModel(): Promise<void> {
  if (krBaseModel.value) return Promise.resolve();
  loading ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) })
    .load('krJpOffset')
    .then((m) => void (krBaseModel.value = m))
    .catch(() => {})
    .finally(() => (loading = null));
  return loading;
}

/** 저장된 보정 쌍 */
export const krCalibrationPairs = computed(() => store.value.value.pairs);

if (typeof window !== 'undefined') {
  effect(() => {
    if (krCalibrationPairs.value.length > 0 && !krBaseModel.value) void loadKrBaseModel();
  });
}

/** 보정 계산기. 보정 쌍이 없거나 모델을 아직 못 불렀으면 null(빌드 때 예상일 그대로) */
export const krCalibration = computed<KrCalibration | null>(() => {
  const pairs = krCalibrationPairs.value;
  const model = krBaseModel.value;
  if (!pairs.length || !model) return null;
  const cal = makeKrCalibration(model, pairs);
  return cal.pairs.length ? cal : null;
});
