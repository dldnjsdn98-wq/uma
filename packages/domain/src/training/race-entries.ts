/** 출주표(사용자가 정한 턴별 레이스). 추천에 쓰는 것은 `training-advice`가 한다 */
import type { Race } from '@uma/schema/data';
import { distanceType, type DistanceType } from '../race/index.ts';
import type { RaceEntry, TrainingEntry, TrainingPurpose } from './session-types.ts';
import { DEBUT_TURN, textKey } from './text.ts';
import { UNKNOWN_TURN } from './turns.ts';

/** 턴마다 하나(뒤의 것), 턴 순. 기록은 느슨하게 저장하므로 모양이 다른 줄은 버린다 */
export function cleanEntries(entries: readonly RaceEntry[]): RaceEntry[] {
  if (!Array.isArray(entries)) return [];
  const byTurn = new Map<number, RaceEntry>();
  for (const e of entries as readonly (Partial<RaceEntry> | null)[]) {
    const { turn, raceId } = e ?? {};
    if (!Number.isInteger(turn) || turn! <= UNKNOWN_TURN || typeof raceId !== 'string' || !raceId)
      continue;
    byTurn.set(turn!, { turn: turn!, raceId });
  }
  return [...byTurn.values()].sort((a, b) => a.turn - b.turn);
}

/** 파이널즈 앞 마지막 턴(시니어급 12월 후반) */
export const LAST_TURN = 72;
/** 맞는 적성으로 보는 기준: 마장과 거리가 모두 A(추천 행동의 레이스와 같다) */
const FIT_APTITUDE = 7;
const GRADES: readonly Race['grade'][] = ['G1', 'G2', 'G3', 'OP', 'Pre-OP'];
const isGraded = (r: Race) => GRADES.indexOf(r.grade) <= GRADES.indexOf('G3');

export type RaceAptitudes = Readonly<Record<Race['terrain'] | DistanceType, number>>;

export interface RaceFilter {
  /** 육성마의 적성. 주면 마장과 거리가 모두 맞는 레이스만 */
  aptitudes?: RaceAptitudes | null;
  /** OP와 Pre-OP도 넣는다 */
  minor?: boolean;
}

export interface TurnRaces {
  turn: number;
  /** 고를 수 있는 레이스(등급 순) */
  races: Race[];
  /** 출주표에 있는 레이스 id */
  picked: string | null;
}

/** 레이스가 열리는 턴들 */
const turnsOf = (r: Race): number[] =>
  r.schedule.map((s) => (s.year - 1) * 24 + (s.month - 1) * 2 + s.half);

/**
 * 이름(다른 표기 포함)과 턴으로 레이스를 찾는다. 다른 표기가 다른 레이스의 이름과 같을 수 있어 그 턴에 열리는 것이 먼저고,
 * 없으면 이름이 같은 것이다
 */
export function findRace(races: readonly Race[], name: string, turn: number): Race | null {
  const key = textKey(name);
  if (!key) return null;
  const named = races.filter((r) => textKey(r.nameKo) === key);
  const same = [...named, ...races.filter((r) => r.aliases?.some((a) => textKey(a) === key))];
  return same.find((r) => turnsOf(r).includes(turn)) ?? named[0] ?? null;
}

/** 출주표를 고칠 목록: 데뷔 뒤부터 파이널즈 앞까지, 고를 것이 있는 턴만. 이미 고른 레이스는 거르지 않는다 */
export function raceTable(
  races: readonly Race[],
  entries: readonly RaceEntry[],
  { aptitudes, minor }: RaceFilter = {},
): TurnRaces[] {
  const picked = new Map(entries.map((e) => [e.turn, e.raceId]));
  const byTurn = new Map<number, Race[]>();
  for (const r of races) {
    const shown =
      (minor || isGraded(r)) &&
      (!aptitudes ||
        Math.min(aptitudes[r.terrain], aptitudes[distanceType(r.distance)]) >= FIT_APTITUDE);
    for (const turn of turnsOf(r)) {
      if (turn <= DEBUT_TURN || turn > LAST_TURN) continue;
      if (shown || picked.get(turn) === r.id) byTurn.set(turn, [...(byTurn.get(turn) ?? []), r]);
    }
  }
  const turns = new Set([...byTurn.keys(), ...picked.keys()]);
  return [...turns]
    .sort((a, b) => a - b)
    .map((turn) => ({
      turn,
      races: (byTurn.get(turn) ?? []).sort(
        (a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade),
      ),
      picked: picked.get(turn) ?? null,
    }));
}

/** 그 턴의 레이스를 바꾼 출주표(null = 뺌) */
export const withEntry = (
  entries: readonly RaceEntry[],
  turn: number,
  raceId: string | null,
): RaceEntry[] =>
  cleanEntries([...entries.filter((e) => e.turn !== turn), ...(raceId ? [{ turn, raceId }] : [])]);

/** 지난 육성 하나의 기록 */
export interface PastRun {
  createdAt: string;
  trainee: string | null;
  log: readonly TrainingEntry[];
}

/** 지난 육성의 출주표와 그때의 목적 */
export interface PastPlan {
  entries: RaceEntry[];
  purpose: TrainingPurpose | null;
}

/** 같은 육성마의 가장 최근 출주표와 그 육성의 목적. 출주표가 비어 있는 것은 건너뛴다. 없으면 null */
export function lastPlan(runs: readonly PastRun[], trainee: string | null): PastPlan | null {
  if (!trainee) return null;
  const mine = runs
    .filter((r) => r.trainee === trainee)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const { log } of mine) {
    const last = log.findLast((e) => e.kind === 'race-entries');
    const entries = last ? cleanEntries(last.entries) : [];
    if (!entries.length) continue;
    const purpose = log.findLast((e) => e.kind === 'set-purpose')?.purpose;
    return { entries, purpose: purpose === 'main' || purpose === 'factor' ? purpose : null };
  }
  return null;
}

/** 그 가운데 출주표만 */
export const lastEntries = (runs: readonly PastRun[], trainee: string | null): RaceEntry[] | null =>
  lastPlan(runs, trainee)?.entries ?? null;
