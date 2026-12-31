/**
 * 훈련 비교(TRN-13 2단계): 한 턴에 눌러 본 훈련의 상승량과 실패율을 나란히 놓는다. 게임은 고른 훈련 하나의 값만
 * 보여 주므로, 안 눌러 본 훈련은 추측하지 않는다. 우정·힌트·시나리오(3단계)는 `markComparison`이 표시로 더하고(시나리오 값은 표 밖)
 * 상승량에 섞지 않는다. 체력 변화는 보지 않는다
 */
import type { StatName } from '../training/index.ts';
import { overCap } from './caps.ts';
import { STAT_KEYS, type SpecialGains, type StatGap, type TrainingMenuRead } from './types.ts';

/** 훈련 이름 옆 표시(3단계). 단추로 아는 것은 안 눌러 본 훈련에도 붙는다. 없는 것은 0·false */
export interface TrainingMarks {
  /** 우정 훈련. 테두리가 가려져 모르면 null */
  friendship: boolean | null;
  /** 우정을 쌓을 서포트 수(쌓는 시기에만) */
  bond: number;
  /** 못 읽은 얼굴이 있어 bond보다 많을 수 있음 */
  bondMore: boolean;
  /** 얼굴이 가려졌거나 못 읽어 우정을 모름(0명이 아니다) */
  bondUnknown: boolean;
  /** 훈련 단추의 `!` */
  hint: boolean;
}

export type TrainingRow =
  | { stat: StatName; status: 'unseen' | 'unread'; marks?: TrainingMarks }
  | {
      stat: StatName;
      status: 'read';
      gains: number[];
      skillPt: number;
      failRate: number;
      /** 목표에 모자란 스탯을 채우는 양의 합. 목표를 쓸 수 없으면 null */
      fill: number | null;
      /** 스탯이 상한에 닿아 적힌 만큼 오르지 않는 칸(`STAT_KEYS` 순). 하나도 없으면 칸이 없다 */
      capped?: boolean[];
      marks?: TrainingMarks;
    };

/** 섬 특훈 줄(무인도). 훈련이 아니라 견주는 순서에는 넣지 않고, 실패율이 없다. unseen = 특훈권이 있는데 안 눌러 봄 */
export type SpecialRow =
  | { status: 'unseen' | 'unread' }
  | {
      status: 'read';
      gains: number[];
      skillPt: number;
      fill: number | null;
      capped?: boolean[];
    };

export interface TrainingComparison {
  /** `STAT_KEYS` 순 다섯 줄 */
  rows: TrainingRow[];
  /** 모자란 스탯을 가장 많이 채우는 훈련(같으면 여럿). 견줄 수 없거나 모두 같으면 빈 목록 */
  most: StatName[];
  /** 눌러 봤거나 특훈권이 있을 때만 */
  special?: SpecialRow;
}

/** 이만큼은 눌러 봐야 견준다 */
const MIN_SEEN = 2;

export const isRead = (xs: readonly (number | null)[]): xs is number[] =>
  xs.length === STAT_KEYS.length && xs.every((x) => x != null);

/** 모자란 만큼까지만 센다: 목표를 넘기는 양은 채우는 것이 아니다 */
const fillOf = (gains: readonly number[], short: readonly StatGap[]) =>
  short.reduce((sum, s) => sum + Math.min(s.gap, gains[STAT_KEYS.indexOf(s.stat)]!), 0);

type Room = readonly (number | null)[];
const cappedOf = (gains: readonly number[], room: Room): { capped?: boolean[] } => {
  const capped = overCap(gains, room).map((x) => x > 0);
  return capped.includes(true) ? { capped } : {};
};

/**
 * @param short 목표에 모자란 스탯(`shortfalls`). 목표의 주자가 아니거나 스탯을 못 읽었으면 null
 * @param special 눌러 본 섬 특훈. ready = 안 눌러 봤지만 특훈권이 있음
 * @param room 칸마다 상한까지 남은 양(`statRoom`). 상승량은 게임에 적힌 그대로 두고, 다 오르지 않는 칸만 표시한다
 * @returns 섬 특훈까지 두 개 이상 눌러 보기 전에는 null
 */
export function compareTrainings(
  reads: readonly TrainingMenuRead[],
  short: readonly StatGap[] | null,
  special: SpecialGains | 'ready' | null = null,
  room: Room = [],
): TrainingComparison | null {
  // 같은 훈련을 다시 눌렀으면 나중 값
  const seen = new Map(reads.map((r) => [r.selected, r]));
  const pressed = special && special !== 'ready' ? special : null;
  if (seen.size + (pressed ? 1 : 0) < MIN_SEEN) return null;
  const rows = STAT_KEYS.map((stat): TrainingRow => {
    const r = seen.get(stat);
    if (!r) return { stat, status: 'unseen' };
    if (!isRead(r.gains) || r.skillPt == null || r.failRate == null)
      return { stat, status: 'unread' };
    return {
      stat,
      status: 'read',
      gains: [...r.gains],
      skillPt: r.skillPt,
      failRate: r.failRate,
      fill: short && fillOf(r.gains, short),
      ...cappedOf(r.gains, room),
    };
  });
  const fills = rows.flatMap((r) =>
    r.status === 'read' && r.fill != null ? [{ stat: r.stat, fill: r.fill }] : [],
  );
  const top = Math.max(...fills.map((f) => f.fill));
  const most = fills.filter((f) => f.fill === top).map((f) => f.stat);
  return {
    rows,
    most: most.length < fills.length ? most : [],
    ...(special
      ? { special: pressed ? specialRow(pressed, short, room) : { status: 'unseen' } }
      : {}),
  };
}

function specialRow(
  { gains, skillPt }: SpecialGains,
  short: readonly StatGap[] | null,
  room: Room,
): SpecialRow {
  if (!isRead(gains) || skillPt == null) return { status: 'unread' };
  return {
    status: 'read',
    gains: [...gains],
    skillPt,
    fill: short && fillOf(gains, short),
    ...cappedOf(gains, room),
  };
}
