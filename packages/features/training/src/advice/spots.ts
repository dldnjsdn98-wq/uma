/**
 * 지금 화면의 훈련 단추·선택지 자리(인식 사건 `training-spots`, T26). `state.ts`가 넣고 `on-screen-state.ts`가 읽는다.
 * 이 파일은 그 둘을 import하지 않는다(고리 방지)
 */
import { batch, signal } from '@preact/signals';
import type { ScreenKind } from '@uma/capture';
import { reading } from '../frame-watch.ts';
import type { AdviceSpots } from './on-screen.ts';

/** 훈련 메뉴가 아니면 key는 이벤트 기록의 key(`entryFromRecognition`)와 같게 머리를 붙인 것이다 */
export const spots = signal<AdviceSpots | null>(null);

/** 지금 뜬 이벤트가 시작된 시각. 그 전에 읽은 이벤트는 지금 뜬 것이 아니다 */
export const eventSince = signal(0);
export const onEventScreen = (): void => void (eventSince.value = Date.now());

/** 두르던 선택지가 없어졌다: 눌렀다. 육성 메인으로 돌아왔거나 새 자리나 새 이벤트가 오면 아니다 */
export const picked = signal(false);

/**
 * 훈련 메뉴를 나왔거나 육성 메인에서 다른 화면으로 갔다: 방금 한 행동을 다시 권하지 않게, 다시 할 수 있는 화면인 것을 확인할
 * 때까지 화면 위에 추천을 보이지 않는다(D395). 훈련을 실행한 뒤의 연출과 결과 화면에도 위쪽 칸이 보여 육성 메인과 화면 종류가
 * 같다
 */
export const gone = signal(false);

/** 메인의 단추를 보았어도, 다른 화면을 거쳤으면 이만큼(ms) 이어져야 한다: 확인 창의 [OK] 뒤에도 메인이 잠깐 보인다 */
const MAIN_MS = 800;
/** 단추를 모르는 배치(다른 시나리오, 합숙)에서 육성 화면이 이만큼 이어지면 메인으로 본다 */
const STAY_MS = 1500;
/** 못 알아본 프레임이 이만큼이면 메뉴에서 [돌아간다]가 아니라 훈련을 실행한 것이다 */
const RUN_FRAMES = 2;

interface Left {
  turn: number | null;
  /** 훈련 메뉴에서 나왔는지 */
  menu: boolean;
  /** 그 뒤 육성 화면이 아닌 프레임이 있었는지 */
  passed: boolean;
  /** 그 가운데 못 알아본 화면과 이벤트의 프레임 수. 스킬 화면처럼 메인에서 여는 화면은 세지 않는다 */
  ran: number;
  /** 나오기 전에 육성 메인의 단추를 보았는지: 아는 배치라, 돌아오면 단추가 다시 보인다 */
  known: boolean;
  /** 육성 화면이 이어진 때와, 그때 단추가 보였는지 */
  since: number | null;
  main: boolean;
}
let left: Left | null = null;
/** 화면을 나오기 전의 턴 */
let turnBefore: number | null = null;
let wasReading: typeof reading.value = null;
/** 마지막 육성 화면에서 메인의 단추를 보았는지 */
let mainSeen = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function leave(menu: boolean): void {
  left ??= {
    turn: turnBefore,
    menu,
    passed: false,
    ran: 0,
    known: mainSeen,
    since: null,
    main: false,
  };
  left.menu ||= menu;
  gone.value = true;
}
function back(): void {
  clearTimeout(timer);
  left = null;
  gone.value = false;
}

/** 프레임마다, 그 프레임의 자리와 `watchFrame` 뒤에 부른다. covered = 우리 패널이 덮음. turn = 지금 기록의 마지막 턴 */
export function watchLeft(kind: ScreenKind, covered: boolean, turn: number | null): void {
  // 외출의 이벤트처럼 못 알아본 화면이 짧게 지나고 바로 이벤트일 수도 있다
  if (wasReading === 'hud' && reading.peek() !== 'hud') {
    leave(false);
    // `reading`은 못 알아본 화면이 세 프레임 이어져야 바뀐다
    if (kind === 'other') left!.ran = RUN_FRAMES;
  }
  wasReading = reading.peek();
  const main = !!spots.peek()?.soft?.length;
  if (kind === 'training-hud' && !left) mainSeen = main;
  if (!left) return void (turnBefore = turn);
  clearTimeout(timer);
  if (kind !== 'training-hud') {
    left.since = null;
    // 덮여서 못 알아본 것일 수 있다
    if (covered) return;
    left.passed = true;
    if (kind === 'other') left.ran++;
    // 이벤트는 취소하고 돌아온 것이 아니다
    else if (kind === 'training-event') left.ran = RUN_FRAMES;
    return;
  }
  // 새 턴의 값을 읽었다
  if (turn !== left.turn) {
    back();
    turnBefore = turn;
    return;
  }
  // 행동을 실행한 뒤다: 단추가 보이거나 턴이 바뀌어야 메인이다
  if (!main && (left.menu || left.known) && left.ran >= RUN_FRAMES) return void (left.since = null);
  // 단추가 없는 화면이 이어진 시간은 메인이 이어진 것으로 세지 않는다
  if (main && !left.main) left.since = null;
  left.main = main;
  left.since ??= Date.now();
  const wait = (main ? (left.passed ? MAIN_MS : 0) : STAY_MS) - (Date.now() - left.since);
  if (wait <= 0) back();
  // 화면이 멈춰 있으면 프레임이 오지 않는다
  else timer = setTimeout(back, wait);
}

/** kind = 그 프레임의 화면 */
export function onSpots(
  { key, screen, spots: list, avoid, soft }: AdviceSpots,
  conn: string,
  kind: ScreenKind | null,
): void {
  const was = spots.peek();
  const now = `${conn}:${screen === 'menu' ? '' : 'event:'}${key}`;
  const same = was?.key === now || was?.key === `${conn}:${key}`;
  batch(() => {
    picked.value =
      screen === null &&
      same &&
      kind !== 'training-hud' &&
      (was?.screen === 'event' || picked.peek());
    // 훈련 뒤의 이벤트에서는 그대로 둔다: 이벤트가 끝나고 앞 턴의 값이 남은 화면이 잠깐 나온다
    if (screen === 'menu') back();
    else if (was?.screen === 'menu') leave(true);
    // 화면 종류를 벗어나지 않고 다음 이벤트로 바뀌면 새 key로 자리 없음이 먼저 온다
    if (screen === null && was?.key !== now) onEventScreen();
    spots.value = { key: now, screen, spots: list, avoid, ...(soft ? { soft } : {}) };
  });
}

/** 멈췄거나 끊겼다: 그 사이 화면이 바뀔 수 있어 옛 자리를 버린다. 다시 시작하면 화면 사건과 자리가 새로 온다 */
export function clearSpots(): void {
  spots.value = null;
  back();
  turnBefore = null;
  wasReading = null;
  mainSeen = false;
  eventSince.value = 0;
  picked.value = false;
}
