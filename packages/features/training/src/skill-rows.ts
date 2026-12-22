/**
 * 스킬 습득 화면에 지금 보이는 줄(인식 사건 `training-skill-rows`). `state.ts`가 사건을 넣고 `skill-outlines.ts`가 읽는다.
 * 화면을 벗어나거나 인식이 멈추면 비운다.
 */
import { signal } from '@preact/signals';
import type { ScreenKind, TrainingRecognitionEvent } from '@uma/schema/capture';

type RowsEvent = Extract<TrainingRecognitionEvent, { type: 'training-skill-rows' }>;

/** 멈춘 화면에서 이름이 확실해질 때까지 연달아 볼 프레임 수. 끝내 못 읽는 줄이 있어도 계속 돌지 않게 막는다 */
const FOLLOW_UPS = 6;
/** 움직이는 동안 이어 볼 프레임 수(2fps에서 30초). 움직임으로만 보이는 화면에서 끝없이 돌지 않게 막는다 */
const MOVING_FRAMES = 60;

/** 테두리를 그릴 수 있고 켜져 있을 때만 이어 본다(그 밖에는 샘플러를 그대로 둔다) */
let watching = false;
export const watchRows = (on: boolean): void => {
  watching = on;
};

export const skillRows = signal<RowsEvent | null>(null);
let followUps = 0;

/** 화면이 바뀜: 스킬 화면이 아니면 비운다. 들어올 때는 이름을 빨리 확정하려고 몇 장 더 본다 */
export function onScreen(kind: ScreenKind | null): void {
  skillRows.value = null;
  followUps = kind === 'training-skills' ? FOLLOW_UPS : 0;
}

export function onSkillRows(e: RowsEvent): void {
  skillRows.value = e;
  // 스크롤이 길어도 멈춘 순간을 놓치지 않게 넉넉히 두고, 멈추면 이름을 확정할 만큼만 남긴다
  followUps = e.moving ? MOVING_FRAMES : Math.min(followUps, FOLLOW_UPS);
}

/**
 * 비슷한 프레임도 건너뛰지 말고 봐야 하는지(한 장 쓴다). 샘플러는 거의 같은 프레임을 2초 동안 건너뛰는데,
 * 그러면 목록이 멈춘 것과 줄 이름을 그만큼 늦게 안다
 */
export function wantsNextFrame(): boolean {
  if (!watching || followUps <= 0) return false;
  const e = skillRows.value;
  if (e && !e.moving && e.rows.every((r) => r.sure)) return false;
  followUps--;
  return true;
}
