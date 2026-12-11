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
  /** 개발 중 기능일 때만: 진단 한 줄 */
  diag: string | null;
}

export function toLiveStatus(i: {
  running: boolean;
  paused: boolean;
  kind: string | null;
  counts: { cards: number; supports: number; factors: number };
  frames: number;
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
    diag: i.diag,
  };
}
