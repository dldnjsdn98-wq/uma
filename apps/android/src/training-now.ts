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
]);
/** 육성이 아닌 것이 분명한 화면. 서포트 상세와 스킬 구입은 육성 중에도 열려 여기에 없다 */
const ELSEWHERE: ReadonlySet<LiveScreen> = new Set<LiveScreen>([
  'owned-cards',
  'support-list',
  'factor-detail',
  'factor-reroll',
]);

/** 모르는 화면이 이만큼(ms) 이어지면 육성을 나간 것으로 본다. 레이스와 연출은 이보다 짧게 끊긴다 */
export const LEFT_MS = 60_000;

export interface TrainingNow {
  now: ReadonlySignal<boolean>;
  /** 가져오기가 읽은 화면. 읽지 않는 중(일시 정지 등)이면 null이고 앞의 판단을 지킨다 */
  screen(kind: LiveScreen | null): void;
  /** 육성 도우미가 화면을 읽는 중인지 */
  helper(on: boolean): void;
}

export function trainingNow(): TrainingNow {
  const seen = signal(false);
  const on = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (v: boolean) => {
    clearTimeout(timer);
    timer = undefined;
    seen.value = v;
  };
  return {
    now: computed(() => on.value && seen.value),
    screen(kind) {
      if (kind === null) {
        clearTimeout(timer);
        timer = undefined;
      } else if (TRAINING.has(kind)) set(true);
      else if (ELSEWHERE.has(kind)) set(false);
      else if (kind === 'other' && seen.peek()) timer ??= setTimeout(() => set(false), LEFT_MS);
    },
    helper: (v) => void (on.value = v),
  };
}
