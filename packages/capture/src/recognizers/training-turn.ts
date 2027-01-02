/**
 * 턴이 바뀌었는지(D507). HUD 인식기가 프레임마다 적고, 그 뒤에 도는 훈련 메뉴 인식기가 쓴다: 중간 화면을 놓치면 앞 턴의 메뉴와
 * 새 턴의 메뉴가 이어져 보인다
 */
import type { FrameInfo } from '@uma/vision';
import type { AnalyzedFrame } from '../registry.ts';

/**
 * 시기로 읽히는 글자면 그 뜻만 남긴 것, 아니면(잘못 읽은 것이면) null. 나머지 글자가 조금 달라도 같은 시기다.
 * 턴 번호는 domain의 `parseTrainingDate`가 정한다
 */
export function periodOf(text: string): string | null {
  const t = text.normalize('NFKC').replace(/\s/g, '').toLowerCase();
  if (/데뷔/.test(t)) return '데뷔';
  if (/파이널|final/.test(t)) return `파이널${/준결승|semi|결승/.exec(t)?.[0] ?? ''}`;
  const year = /주니어|클래식|시니어/.exec(t)?.[0];
  const half = /[전후]반/.exec(t)?.[0];
  const month = Number(/(\d{1,2})월/.exec(t)?.[1]);
  return year && half && month >= 1 && month <= 12 ? `${year}${month}${half}` : null;
}

/**
 * 턴이 바뀔 때마다 1씩 느는 수를 낸다. 시기나 남은 턴을 못 읽은 프레임은 앞과 같은 턴으로 본다. 데뷔 전에는 시기 글자가 늘
 * 같아 남은 턴으로도 가른다(D106)
 */
export function createTurnCounter() {
  let count = 0;
  let last: { period: string; left: number | null } | null = null;
  return (date: string | null, turnsLeft: number | null): number => {
    const period = date === null ? null : periodOf(date);
    if (period === null) return count;
    const left = period === '데뷔' && turnsLeft ? turnsLeft : null;
    const same = last?.period === period;
    const moved = same && left !== null && last!.left !== null && left !== last!.left;
    if (last && (!same || moved)) count++;
    last = { period, left: left ?? (same ? last!.left : null) };
    return count;
  };
}

const turns = new WeakMap<FrameInfo, number>();
export const noteTurn = ({ info }: AnalyzedFrame, turn: number) => turns.set(info, turn);
/** 이 프레임의 턴(`createTurnCounter`의 수). HUD를 읽지 못했으면 null */
export const turnAt = ({ info }: AnalyzedFrame): number | null => turns.get(info) ?? null;
