/**
 * 프레임마다 보는 것: 화면이 끊겼는지(D87), 우리 패널이 읽을 자리를 덮었는지(D85). `state.ts`가 프레임마다 알린다
 */
import { signal } from '@preact/signals';
import type { ScreenKind, TrainingCover } from '@uma/capture';

/** 이만큼(ms) 처리한 프레임이 없으면 알린다. 첫 프레임은 글자 인식을 불러오느라 14초쯤 걸린다 */
export const STALL_MS = 30_000;
/** 덮인 프레임이 이만큼 이어지면 알린다(스쳐 가는 화면은 뺀다) */
const COVER_FRAMES = 3;

/** 연결은 살아 있는데 게임 화면이 오지 않음(앱 하나만 공유하고 다른 앱을 볼 때도 그렇다: 연결은 끊지 않는다) */
export const stalled = signal(false);
/** 패널이 덮은 자리 */
export const cover = signal<TrainingCover>(null);
/** 이벤트를 보던 중에 패널이 제목을 덮어 화면을 못 알아봄: 보여 주던 선택지를 그대로 둔다 */
export const eventHeld = signal(false);

/**
 * 턴·스탯을 읽은 값이 지금 턴의 것인지(TRN-13). 가리지 않은 육성 화면을 처리할 때마다 늘고, 다른 육성 화면을 보거나
 * 멈추면 0(턴이 지났을 수 있다). 패널이 덮은 동안에는 그대로다
 */
export const hudRead = signal(0);

/**
 * 마지막으로 본 육성 화면에서 패널이 턴·스탯을 덮고 있었다. `cover`와 달리 첫 프레임부터이고, 모르는 화면으로 나가도 남는다:
 * 덮인 채 넘어간 턴의 값은 가리지 않은 육성 화면을 볼 때까지 모른다(D350)
 */
export const hudCovered = signal(false);

/** 처리한 프레임 수. 가렸든 못 알아봤든 는다. 한 프레임의 사건은 그 프레임을 세기 전에 온다 */
export const frameCount = (): number => frames;
let frames = 0;

/** 읽던 화면. 패널이 덮어 못 알아보게 된 동안에도 남는다(D102, D111). `trainingCover`에 넘긴다 */
export const readingFrom = (): TrainingCover => reading.peek();
/** 그 값의 신호. 까닭 없이 못 알아본 화면이 이어지면(레이스, 이야기 장면) null이다 */
export const reading = signal<TrainingCover>(null);
/** 덮인 자리를 모른 채 못 알아본 프레임 수. 패널이 막 열릴 때 한두 장은 자리가 늦게 온다 */
let unexplained = 0;

let lastAt = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let covered = 0;
/** 이 연결에서 육성 화면을 본 적이 있는지(게임 밖 화면에서 알리지 않게) */
let inTraining = false;
/** 마지막으로 알아본 화면이 육성을 하는 중의 것인지. 시작 화면은 아직 아니다. 이벤트의 제목이 덮이면 화면을 못 알아보므로 이것이 근거다(D481) */
let raising = false;
/** 틀림없이 육성을 하는 중이 아닌 화면. 패널이 덮은 확인 창은 서포트 상세로도 읽혀, 그런 것은 앞의 판단을 바꾸지 않는다 */
const OUTSIDE: ReadonlySet<ScreenKind> = new Set([
  'training-start',
  'owned-cards',
  'support-list',
  'factor-detail',
  'factor-result',
]);

/** 육성과 상관없는 화면만 이만큼(ms) 이어지면 육성 화면을 열라고 알린다 */
const AWAY_MS = 5_000;
/**
 * 연결했는데 아직 육성 화면을 보지 못함. 한 번 본 뒤에는 알리지 않는다: 레이스와 이벤트 장면도 못 알아보는 화면이라
 * 육성 중에도 오래 이어진다
 */
export const awaitingTraining = signal(false);
let awaySince: number | null = null;
/** 이 연결에서 육성 화면을 본 적이 있는지. 일시 정지해도 남는다 */
let metTraining = false;
const checkAway = () =>
  void (awaitingTraining.value = awaySince !== null && Date.now() - awaySince >= AWAY_MS);

/** resumed: 같은 연결의 [다시 시작] */
export function startFrameWatch(resumed = false): void {
  stopFrameWatch();
  if (!resumed) metTraining = false;
  lastAt = Date.now();
  timer = setInterval(() => {
    stalled.value = Date.now() - lastAt >= STALL_MS;
    if (stalled.value) hudRead.value = 0;
    // 화면이 멈춰 있으면 프레임이 오지 않는다
    checkAway();
  }, 5000);
}

export function stopFrameWatch(): void {
  clearInterval(timer);
  timer = undefined;
  covered = 0;
  inTraining = false;
  raising = false;
  awaySince = null;
  awaitingTraining.value = false;
  stalled.value = false;
  cover.value = null;
  hudCovered.value = false;
  eventHeld.value = false;
  hudRead.value = 0;
  reading.value = null;
  unexplained = 0;
}

export function watchFrame(kind: ScreenKind, on: TrainingCover): void {
  lastAt = Date.now();
  frames++;
  stalled.value = false;
  if (kind === 'training-hud') {
    hudCovered.value = !!on;
    if (!on) hudRead.value++;
  } else {
    if (on === 'hud') hudCovered.value = true;
    if (kind.startsWith('training-')) hudRead.value = 0;
  }
  inTraining ||= kind.startsWith('training-');
  // 인자 상세와 인자획득은 결과를 읽는 화면이라 육성과 상관있다
  metTraining ||= inTraining;
  if (metTraining || kind === 'factor-detail' || kind === 'factor-result') awaySince = null;
  else awaySince ??= lastAt;
  checkAway();
  if (OUTSIDE.has(kind)) raising = false;
  else if (kind.startsWith('training-')) raising = true;
  covered = on && inTraining && (on !== 'event' || raising) ? covered + 1 : 0;
  cover.value = covered >= COVER_FRAMES ? on : null;
  const now = kind === 'training-hud' ? 'hud' : kind === 'training-event' ? 'event' : null;
  const from = reading.peek();
  if (now || (on && on === from && kind === 'other')) {
    reading.value = now ?? from;
    unexplained = 0;
  } else if (kind !== 'other' || on || ++unexplained > 2) reading.value = null;
  eventHeld.value = reading.peek() === 'event';
}
