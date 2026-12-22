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
/** 스킬 화면에 들어온 뒤의 줄만 받는다. 멈추기 직전에 읽던 프레임의 줄이 늦게 오면 버린다 */
let inside = false;

/** 화면이 바뀜: 스킬 화면이 아니면 비운다. 들어올 때는 이름을 빨리 확정하려고 몇 장 더 본다 */
export function onScreen(kind: ScreenKind | null): void {
  skillRows.value = null;
  inside = kind === 'training-skills';
  followUps = inside ? FOLLOW_UPS : 0;
}

export function onSkillRows(e: RowsEvent): void {
  if (!inside) return;
  skillRows.value = e;
  // 스크롤이 길어도 멈춘 순간을 놓치지 않게 넉넉히 두고, 멈추면 이름을 확정할 만큼만 남긴다
  followUps = e.moving ? MOVING_FRAMES : Math.min(followUps, FOLLOW_UPS);
}

/**
 * 비슷한 프레임도 건너뛰지 말고 봐야 하는지(한 장 쓴다). 샘플러는 거의 같은 프레임을 2초 동안 건너뛰는데,
 * 그러면 목록이 멈춘 것과 줄 이름을 그만큼 늦게 안다
 */
function wantsNextFrame(): boolean {
  if (!watching || followUps <= 0) return false;
  const e = skillRows.value;
  if (e && !e.moving && e.rows.every((r) => r.sure)) return false;
  followUps--;
  return true;
}

/** 줄이 확실해 테두리를 그린 동안 서명 차이를 이만큼 키운다 */
const SENSITIVE = 3;

/**
 * 샘플러 서명을 스킬 화면에 맞춘다. null이면 비슷해도 건너뛰지 않는다.
 * 테두리를 그린 동안에는 차이를 키운다: 비슷한 줄이 이어지는 목록을 딱 한 줄 밀면 화면 전체 평균 차이가 1.0쯤이라
 * (합성 기준, 샘플러 기준은 1.5) 움직임을 2초 늦게 알았다. 값이 넘쳐 돌아가면 차이가 더 커질 뿐이라 놓치지 않는다
 */
export function rowsSignature(sig: Uint8Array | null): Uint8Array | null {
  if (wantsNextFrame()) return null;
  return sig && watching && skillRows.value?.rows.length ? sig.map((v) => v * SENSITIVE) : sig;
}
