/**
 * 가져오기(실시간 인식) selector — 읽기 전용. 다른 기능·앱은 `@uma/feature-import/selectors`로만 읽는다.
 * 안드로이드 버블(T19)이 게임 화면에서 "N종 발견"을 띄울 때 쓴다.
 */
import { computed } from '@preact/signals';
import { session, summary } from './live-state.ts';

export interface LiveFound {
  /** 지금 화면을 읽는 중인지 */
  running: boolean;
  /** 검토 목록에 모인 종류 수(육성 카드 + 서포트 + 인자) */
  count: number;
}

export const liveFound = computed<LiveFound>(() => {
  const s = summary.value;
  return { running: session.value !== null, count: s.cards + s.supports + s.factors };
});
