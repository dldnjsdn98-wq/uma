/** 화면을 옮겨도 남는 덱 화면 상태(저장하지 않는다) */
import { signal } from '@preact/signals';

export type TabId = 'factor' | 'main' | 'compare';
/** 고른 탭(새로고침하면 처음으로) */
export const deckTab = signal<TabId>('factor');
/** 비교 탭에서 고른 것: 인자로 남길 스킬 / 카드 성능 */
export const compareWhat = signal<'factor' | 'perf'>('factor');

/** 다음에 인자작 덱 탭을 그릴 때 '챙길 스킬로 카드 찾기'를 펼쳐 달라는 요청. 펼치면 지운다 */
export const openCases = signal(false);
