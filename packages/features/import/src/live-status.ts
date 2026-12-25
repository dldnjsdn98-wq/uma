/**
 * 실시간 인식 상태 요약(순수 함수): 안드로이드 버블 패널의 "가져오기" 카드(T19)가 그린다.
 * 직렬화 가능한 숫자·이름만(프레임·그림 없음).
 */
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
  /** 인식 진단일 때만: 진단 한 줄 */
  diag: string | null;
}

export function toLiveStatus(i: {
  running: boolean;
  paused: boolean;
  kind: string | null;
  counts: { cards: number; supports: number; factors: number };
  frames: number;
  reroll?: string | null;
  diag: string | null;
}): LiveStatus {
  const screen = !i.running
    ? m.live.idle
    : i.paused
      ? m.live.paused
      : i.kind
        ? (m.live.kinds[i.kind] ?? i.kind)
        : m.live.waiting;
  return {
    running: i.running,
    paused: i.paused,
    screen,
    counts: { ...i.counts },
    frames: i.frames,
    reroll: i.reroll ?? null,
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
