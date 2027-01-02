/**
 * HUD에서 읽은 턴(D507). 시기 글자의 해석은 육성 기록과 같은 것(`parseTrainingDate`)을 써서, 기록이 새 턴으로 보는 화면을 인식기가
 * 앞 턴으로 보거나 그 반대가 되지 않게 한다. 상한(HUD)과 훈련 메뉴가 같은 턴을 쓴다
 */
import { DEBUT_TURN, isBeforeDebut, parseTrainingDate } from '@uma/domain/training';
import type { FrameInfo } from '@uma/vision';
import type { AnalyzedFrame } from '../registry.ts';

export interface ReadTurn {
  /** 1~75. 아직 한 번도 못 읽었으면 null */
  turn: number | null;
  /** 시기가 데뷔 전으로 읽혔다 */
  debut: boolean;
}

/** 시기로 읽히는 글자인지. 아니면 잘못 읽은 것이다 */
export const isDate = (text: string): boolean => parseTrainingDate(text, null, 1) !== null;

/** 못 읽은 프레임은 바뀐 것으로 보지 않는다 */
export const turnChanged = (before: number | null, now: number | null): boolean =>
  before !== null && now !== null && before !== now;

/**
 * 프레임마다 읽은 시기와 남은 턴으로 지금 턴을 낸다. 시기나 데뷔까지 남은 턴을 못 읽었거나 있을 수 없는 수면 앞의 턴이고, 월만 잘못
 * 읽었으면 전후반으로 같은 턴인지 다음 턴인지 가른다
 */
export function createTurnReader() {
  let last: number | null = null;
  return (date: string | null, turnsLeft: number | null, raceDay: boolean): ReadTurn => {
    const debut = isBeforeDebut(date);
    // 데뷔 전의 '실전'은 데뷔전 날이다(D372)
    const read =
      debut && raceDay ? DEBUT_TURN : (parseTrainingDate(date, last, turnsLeft)?.turn ?? null);
    last = read ?? last;
    return { turn: last, debut };
  };
}

const turns = new WeakMap<FrameInfo, number | null>();
/** HUD 인식기가 적고, 그 뒤에 도는 훈련 메뉴 인식기가 쓴다 */
export const noteTurn = ({ info }: AnalyzedFrame, { turn }: ReadTurn) => turns.set(info, turn);
/** 이 프레임의 턴. 모르거나 HUD를 읽지 못했으면 null */
export const turnAt = ({ info }: AnalyzedFrame): number | null => turns.get(info) ?? null;
