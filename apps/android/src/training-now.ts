/**
 * 지금 육성 화면을 읽고 있는지(T28 G3·G4). 버블의 배지와 패널의 차례가 이것 하나를 같이 쓴다.
 * 화면 종류는 가져오기가 읽은 것(`liveScreen`), 켜져 있는지는 육성 도우미가 보낸 값(OverlaySnapshot.live)이다.
 */
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { LiveScreen } from '@uma/feature-import/selectors';

const TRAINING: ReadonlySet<LiveScreen> = new Set<LiveScreen>([
  'training-hud',
  'training-event',
  'training-hint',
  'training-skills',
  'training-start',
  // 육성의 마지막 화면. 결과 인자 등록은 육성 패널이 권한다(D504)
  'factor-result',
]);
/** 육성이 아닌 것이 분명한 화면. 서포트 상세와 스킬 구입은 육성 중에도 열려 여기에 없다 */
const ELSEWHERE: ReadonlySet<LiveScreen> = new Set<LiveScreen>([
  'owned-cards',
  'support-list',
  'factor-reroll',
]);

/**
 * 인자 화면은 이만큼(ms) 육성 밖을 지나온 뒤에만 나간 것으로 본다(D469). 이벤트의 [선택지 효과] 창이 인자 화면으로 읽힐 수
 * 있는데 그 창은 육성 화면에서 바로 뜨고, 정말 나갔으면 홈과 목록을 지나온다
 */
export const AWAY_MS = 10_000;

export interface TrainingNow {
  now: ReadonlySignal<boolean>;
  /** 가져오기가 읽은 화면. 읽지 않는 중(일시 정지 등)이면 null이고 앞의 판단을 지킨다 */
  screen(kind: LiveScreen | null): void;
  /** 육성 도우미가 화면을 읽는 중인지 */
  helper(on: boolean): void;
  /** 연결이 끊겼다: 다음 연결은 처음부터 본다 */
  reset(): void;
}

/**
 * 모르는 화면(`other`)은 아무리 길어도 나간 증거가 아니다(D470): 게임의 공지 창, 자리를 비운 레이스와 연출도 그렇게 읽힌다.
 * 틀렸을 때 육성으로 남으면 배지에 숫자가 없을 뿐이지만, 나간 것으로 보면 육성 중에 가져오기가 추천을 밀어낸다.
 */
export function trainingNow(): TrainingNow {
  const seen = signal(false);
  const on = signal(false);
  /** 마지막 육성 화면 뒤로 육성도 인자 화면도 아닌 화면을 본 시간(ms). 일시 정지한 동안도 센다 */
  let away = 0;
  let since: number | null = null;
  const set = (v: boolean) => {
    away = 0;
    since = null;
    seen.value = v;
  };
  return {
    now: computed(() => on.value && seen.value),
    screen(kind) {
      if (kind && TRAINING.has(kind)) return set(true);
      if (kind && ELSEWHERE.has(kind)) return set(false);
      if (kind !== 'factor-detail') {
        since ??= Date.now();
        return;
      }
      if (since !== null) away += Date.now() - since;
      since = null;
      if (away >= AWAY_MS) set(false);
    },
    helper: (v) => void (on.value = v),
    reset: () => set(false),
  };
}
