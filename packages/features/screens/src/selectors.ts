/** 다른 기능에 공개하는 읽기 전용 값 */
import { computed } from '@preact/signals';
import { entries } from './state.ts';

/** 보관한 사진 수 */
export const screenCount = computed(() => entries.value.length);
