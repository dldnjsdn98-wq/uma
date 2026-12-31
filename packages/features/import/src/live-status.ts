/**
 * 실시간 인식 상태 요약(순수 함수): 안드로이드 버블 패널의 "가져오기" 카드(T19)가 그린다.
 * 직렬화 가능한 숫자·이름만(프레임·그림 없음).
 */
import type { ScreenKind } from '@uma/schema/capture';
import { m } from './messages.ts';

export interface LiveStatus {
  running: boolean;
  paused: boolean;
  /** 화면 종류 이름(예: "보유 우마무스메 목록", "인식할 화면 대기 중") */
  screen: string;
  counts: { cards: number; supports: number; factors: number };
  frames: number;
  /** 재획득 화면을 읽었을 때만: 읽는 회차와 줄 수 한 줄 */
  reroll?: string | null;
  /** 재획득 화면을 읽는 동안만: 읽어 둔 회차로 견준 추천(FAC-11). 추천이 없으면 싣지 않는다 */
  rerollPick?: LiveRerollPick;
  /** 읽은 본인 인자(버블의 [본인 인자 저장]). 없으면 싣지 않는다 */
  own?: LiveOwn;
  /** 우리 패널이 읽을 자리를 덮어 읽지 못한다('factor' = 인자 상세). 덮지 않았으면 싣지 않는다 */
  covered?: 'factor';
  /** 읽는 줄이 누구의 것인지 모르는데, 우리 패널이 위쪽 초상을 덮고 있다(D492). 아니면 싣지 않는다 */
  ownerHidden?: true;
  /** 인식 진단일 때만: 진단 한 줄 */
  diag: string | null;
}

/** 회차 추천 문구. 만드는 곳은 인자 평가의 `rerollPickFor` */
export interface LiveRerollPick {
  /** 추천한 회차, 또는 비슷하거나 앞선 회차 */
  title: string;
  /** 이유 */
  text: string;
  /** 대안 하나 */
  more: string | null;
  /** 덜 읽어 뺀 회차 */
  note: string | null;
}

export interface LiveOwn {
  /** 우마무스메 이름. 여럿이면 마지막으로 본 개체의 것이고, 모르면 null */
  name: string | null;
  /** 함께 저장할(저장한) 다른 본인 개체 수. 없으면 싣지 않는다 */
  others?: number;
  /** 저장하면 들어갈 인자 수 */
  ready: number;
  /** 확실하지 않아 저장에 들어가지 않는 줄 수. 저장은 할 수 있다 */
  check: number;
  /** 버블에서 저장한 것을 되돌릴 수 있는지 */
  saved?: boolean;
}

const pickText = ({ title, text, more, note }: LiveRerollPick): LiveRerollPick => ({
  title,
  text,
  more,
  note,
});

export function toLiveStatus(i: {
  running: boolean;
  paused: boolean;
  kind: ScreenKind | null;
  counts: { cards: number; supports: number; factors: number };
  frames: number;
  reroll?: string | null;
  rerollPick?: LiveRerollPick | null;
  own?: LiveOwn | null;
  covered?: boolean;
  ownerHidden?: boolean;
  diag: string | null;
}): LiveStatus {
  const screen = !i.running
    ? m.live.idle
    : i.paused
      ? m.live.paused
      : i.kind
        ? m.live.kinds[i.kind]
        : m.live.waiting;
  return {
    running: i.running,
    paused: i.paused,
    screen,
    counts: { ...i.counts },
    frames: i.frames,
    reroll: i.reroll ?? null,
    ...(i.rerollPick && i.running && !i.paused && { rerollPick: pickText(i.rerollPick) }),
    ...(i.own && { own: { ...i.own } }),
    ...(i.covered && i.running && !i.paused && { covered: 'factor' as const }),
    ...(i.ownerHidden && i.running && !i.paused && { ownerHidden: true as const }),
    diag: i.diag,
  };
}

/** 진단 줄이 이만큼 지난 프레임이면 옛 값이라고 붙인다 */
export const STALE_MS = 5000;

/**
 * 진단 줄 뒤에 붙일 "마지막 프레임 N초 전"(오래됐을 때만). 다른 기능(육성 도우미)이 화면 캡처를 가져가면
 * 가져오기 세션은 프레임을 받지 못해 진단 줄이 옛 값에 멈춘다(APK 108): 멈춘 줄임을 드러낸다.
 */
export function staleNote(lastAt: number | null, now: number): string | null {
  if (lastAt === null || now - lastAt < STALE_MS) return null;
  return m.live.stale(Math.round((now - lastAt) / 1000));
}
