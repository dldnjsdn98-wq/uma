/** 재획득 묶음 편집 규칙(순수). 저장은 actions.ts의 updateReroll이 한다 */
import { createId } from '@uma/core';
import {
  mergeFactors,
  normalizeFactorName,
  suggestFactorName,
  type FactorCatalog,
} from '@uma/domain/factors';
import type { FactorEntry, FactorReroll, FactorRerollRound } from '@uma/schema/factors';
import type { RecognizedRow } from '../recognize/recognize.ts';

/** 다음에 넣을 회차: 비어 있는 가장 앞 번호(중간에 빠진 회차부터 채운다) */
export function nextRound(r: Pick<FactorReroll, 'rounds'>): number {
  const used = new Set(r.rounds.map((x) => x.round));
  let n = 0;
  while (used.has(n)) n++;
  return n;
}

export const addRound = (r: FactorReroll, round: number, at: string): FactorReroll =>
  r.rounds.some((x) => x.round === round)
    ? r
    : {
        ...r,
        rounds: [
          ...r.rounds,
          { round, factors: [], complete: false, source: 'manual', updatedAt: at },
        ].sort((a, b) => a.round - b.round),
      };

export const editRound = (
  r: FactorReroll,
  round: number,
  change: (x: FactorRerollRound) => FactorRerollRound,
): FactorReroll => ({ ...r, rounds: r.rounds.map((x) => (x.round === round ? change(x) : x)) });

/** 남긴 회차를 바꾼다. 등록한 개체는 전 회차의 것이라 연결을 끊는다(개체는 남는다) */
export const keepRound = (r: FactorReroll, round: number | null): FactorReroll =>
  r.keptRound === round ? r : { ...r, keptRound: round, individualId: null };

export function withoutRound(r: FactorReroll, round: number): FactorReroll {
  const next = r.keptRound === round ? keepRound(r, null) : r;
  return { ...next, rounds: next.rounds.filter((x) => x.round !== round) };
}

/** 사용자가 확인했거나 직접 넣은 줄. 다시 읽은 값으로 바꾸지 않는다 */
const isUserRow = (f: FactorEntry) => f.reviewed || (f.origin !== 'intent' && f.origin !== 'ocr');

const keyOf = (f: FactorEntry) => normalizeFactorName(f.name);

/**
 * 화면에서 읽은 줄이 목록의 몇 번째인지(0부터). 그 밖의 줄은 null:
 * 사진에서 읽은 줄의 position은 사진마다 0부터라 견줄 수 없다.
 */
const screenRow = (f: FactorEntry): number | null =>
  f.origin === 'intent' && f.sources.includes('capture') ? (f.position?.row ?? null) : null;

/** 사용자가 고치거나 확인한 줄이 화면 목록의 몇 번째였는지. 화면에서 온 줄이 아니면 null */
const editedRow = (f: FactorEntry): number | null =>
  f.sources.length > 0 && f.sources.every((s) => s === 'capture')
    ? (f.position?.row ?? null)
    : null;

/** 화면 줄의 원문은 읽은 모양을 많이 나온 순서로 이은 것이라 더 읽으면 늘어난다. 가장 많이 나온 모양 */
const leadRaw = (f: FactorEntry) => f.raw?.split(' / ')[0] || undefined;

/**
 * 다시 읽은 줄이 사용자 줄을 읽은 것인지 가리는 함수(D221).
 * - 이름이 같거나, 원문이나 가장 많이 나온 모양이 같으면 그 줄이다. 뒤에 붙은 모양은 줄이 밀린 프레임에서 온 이웃 줄일
 *   수 있어(D162) 보지 않는다.
 * - 그렇게 찾지 못한 화면 줄은 줄 번호가 같은 새 줄이다. 다만 앞서 다른 번호로 읽은 이름이면 목록이 밀린 것이라 버리지 않는다.
 */
function userRowMatcher(old: readonly FactorEntry[], next: readonly FactorEntry[]) {
  const users = old.filter(isUserRow);
  const same = (u: FactorEntry, f: FactorEntry) =>
    keyOf(u) === keyOf(f) || (!!f.raw && (f.raw === u.raw || leadRaw(f) === leadRaw(u)));
  const lost = new Set(users.filter((u) => !next.some((f) => same(u, f))).map(editedRow));
  const rowOf = new Map(old.filter((f) => !isUserRow(f)).map((f) => [keyOf(f), screenRow(f)]));
  return (f: FactorEntry) => {
    if (users.some((u) => same(u, f))) return true;
    const n = screenRow(f);
    const before = rowOf.get(keyOf(f));
    return n !== null && lost.has(n) && (before == null || before === n);
  };
}

/**
 * 같은 회차를 다시 읽은 결과를 합친다.
 * - 사용자 줄은 그대로 두고, 그 줄을 다시 읽은 새 줄은 버린다(이름을 고친 줄이 다시 생기지 않게, `userRowMatcher`).
 * - 이번에 안 읽힌 인식 줄은 남긴다(나눠 읽기). 두 번 다 끝까지 읽었을 때만 새로 읽은 것으로 바꾼다.
 * - 화면에서 읽은 줄끼리는 줄 번호가 같으면 이름이 달라도 같은 줄이다: 앞서 잘못 읽은 이름을 새로 읽은 것으로 바꾼다(D157).
 * - 새로 읽은 줄에 별이 없으면 전에 읽은 별을 쓴다.
 */
export function mergeRound(
  old: FactorRerollRound | undefined,
  next: FactorRerollRound,
): FactorRerollRound {
  if (!old) return next;
  const isUsers = userRowMatcher(old.factors, next.factors);
  const before = new Map(old.factors.map((f) => [keyOf(f), f]));
  const read = next.factors
    .filter((f) => !isUsers(f))
    .map((f) => (f.stars == null && !f.conflict ? { ...f, stars: starsOf(before, f) } : f));
  const readNames = new Set(read.map(keyOf));
  const readRows = new Set(next.factors.map(screenRow).filter((n) => n !== null));
  const reread = old.complete && next.complete;
  const replaced = (f: FactorEntry) => {
    const n = screenRow(f);
    return reread || readNames.has(keyOf(f)) || (n !== null && readRows.has(n));
  };
  const kept = old.factors.filter((f) => isUserRow(f) || !replaced(f));
  return { ...next, factors: [...kept, ...read], complete: old.complete || next.complete };
}
const starsOf = (before: ReadonlyMap<string, FactorEntry>, f: FactorEntry) =>
  before.get(keyOf(f))?.stars ?? null;

/** 회차 하나를 넣거나 바꾼다(회차 순서 유지) */
export const withRound = (rounds: readonly FactorRerollRound[], next: FactorRerollRound) =>
  [...rounds.filter((r) => r.round !== next.round), next].sort((a, b) => a.round - b.round);

/**
 * 사진에서 읽은 줄을 회차에 더한다(여러 번 나눠 찍을 수 있다). 합치는 규칙은 화면을 다시 읽을 때와 같다:
 * 사용자 줄은 그대로, 같은 인식 줄은 새로 읽은 값으로.
 */
export function addRecognized(
  round: FactorRerollRound,
  rows: readonly RecognizedRow[],
  catalog: FactorCatalog,
): { round: FactorRerollRound; duplicates: number } {
  const fresh = rows.map((r) => suggestFactorName({ ...r, id: createId('r') }, catalog));
  const read = mergeFactors(fresh, catalog);
  const known = new Set(round.factors.map(keyOf));
  return {
    round: mergeRound(round, { ...round, factors: read.factors, complete: false }),
    duplicates: read.duplicates + read.factors.filter((f) => known.has(keyOf(f))).length,
  };
}

/** 새로 넣었거나 값이 바뀐 줄은 직접 넣은 줄로 본다(화면을 다시 읽어도 바뀌지 않게) */
export function markEdited(
  before: readonly FactorEntry[],
  after: readonly FactorEntry[],
): FactorEntry[] {
  const byId = new Map(before.map((f) => [f.id, f]));
  return after.map((f) => {
    const old = byId.get(f.id);
    const same =
      old &&
      old.name === f.name &&
      old.stars === f.stars &&
      old.category === f.category &&
      old.reviewed === f.reviewed;
    return same ? f : { ...f, origin: 'manual' as const };
  });
}
