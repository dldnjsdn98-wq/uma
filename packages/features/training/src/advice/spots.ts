/**
 * 지금 화면의 훈련 단추·선택지 자리(인식 사건 `training-spots`, T26). `state.ts`가 넣고 `on-screen-state.ts`가 읽는다.
 * 이 파일은 그 둘을 import하지 않는다(고리 방지)
 */
import { signal } from '@preact/signals';
import type { AdviceSpots } from './on-screen.ts';

/** key는 기록의 key(`entryFromRecognition`)와 같게 머리를 붙인 것이다 */
export const spots = signal<AdviceSpots | null>(null);

export const onSpots = ({ key, screen, spots: list, avoid }: AdviceSpots, conn: string): void =>
  void (spots.value = {
    key: `${conn}:${screen === 'event' ? 'event:' : ''}${key}`,
    screen,
    spots: list,
    avoid,
  });

/** 이벤트 화면에 마지막으로 들어온 시각. 그 전에 읽은 이벤트는 지금 뜬 것이 아니다 */
export const eventSince = signal(0);
export const onEventScreen = (): void => void (eventSince.value = Date.now());

/** 멈췄거나 끊겼다: 그 사이 화면이 바뀔 수 있어 옛 자리를 버린다. 다시 시작하면 화면 사건과 자리가 새로 온다 */
export function clearSpots(): void {
  spots.value = null;
  eventSince.value = 0;
}
