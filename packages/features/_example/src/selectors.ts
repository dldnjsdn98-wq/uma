/** 다른 기능에 공개하는 읽기 전용 값(샘플). */
import { computed } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { memoStore } from './store.ts';

const memo = persisted(memoStore);

export const memoText = computed(() => memo.value.value.text);
