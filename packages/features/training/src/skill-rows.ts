/**
 * 스킬 습득 화면에 지금 보이는 줄(인식 사건 `training-skill-rows`). `state.ts`가 사건을 넣고 `skill-outlines.ts`가 읽는다.
 * 화면을 벗어나거나 인식이 멈추면 비운다.
 */
import { signal } from '@preact/signals';
import type { ScreenKind, TrainingRecognitionEvent } from '@uma/schema/capture';

type RowsEvent = Extract<TrainingRecognitionEvent, { type: 'training-skill-rows' }>;

/** 한 번 부탁하면 비슷한 프레임도 받는 시간(ms). 초당 2장이라 멈춘 뒤 이름을 두 번 읽고도 남는다 */
const BURST_MS = 3000;
/** 움직이는 동안 이어서 부탁하는 최대 횟수(30초). 움직임으로만 보이는 화면에서 끝없이 돌지 않게 막는다 */
const MOVING_FRAMES = 60;

/** 테두리를 그릴 수 있고 켜져 있을 때만 이어 본다(평소에는 비슷한 프레임을 거르는 그대로 둔다) */
let watching = false;
export const watchRows = (on: boolean): void => {
  watching = on;
};

export const skillRows = signal<RowsEvent | null>(null);
/** 앞으로 몇 프레임 동안 더 부탁할지 */
let asks = 0;
/** 스킬 화면에 들어온 뒤의 줄만 받는다. 멈추기 직전에 읽던 프레임의 줄이 늦게 오면 버린다 */
let inside = false;

/** 화면이 바뀜: 스킬 화면이 아니면 비운다. 들어올 때 한 번 부탁해 이름을 빨리 확정한다 */
export function onScreen(kind: ScreenKind | null): void {
  skillRows.value = null;
  inside = kind === 'training-skills';
  asks = inside ? 1 : 0;
}

export function onSkillRows(e: RowsEvent): void {
  if (!inside) return;
  skillRows.value = e;
  // 움직이는 내내 부탁해 멈춘 순간을 놓치지 않고, 멈추면 한 번만 더 부탁해 이름을 확정한다
  asks = e.moving ? MOVING_FRAMES : Math.min(asks, 1);
}

/** T19의 E4 PR에서 `FrameSource`에 더해지는 선택 함수(안드로이드만). 병합되면 그 타입을 쓴다 */
interface CanPassSimilar {
  passSimilar?: (ms: number) => void;
}

/**
 * 프레임 하나를 처리할 때마다 부른다. 소스는 거의 같은 프레임을 2초 동안 거르는데, 그러면 목록이 멈춘 것과 줄 이름을
 * 그만큼 늦게 안다. 필요한 동안만 거르지 말아 달라고 부탁한다(시간이 지나면 저절로 돌아간다)
 */
export function keepWatching(source: object): void {
  if (!watching || asks <= 0) return;
  asks--;
  (source as CanPassSimilar).passSimilar?.(BURST_MS);
}
