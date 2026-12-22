/** 재획득 묶음 편집 규칙(순수). 저장은 actions.ts의 updateReroll이 한다 */
import { createId } from '@uma/core';
import { mergeFactors, suggestFactorName, type FactorCatalog } from '@uma/domain/factors';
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

/** 사진에서 읽은 줄을 더한다. 여러 번 나눠 찍을 수 있어 앞서 읽은 줄은 그대로 둔다 */
export function addRecognized(
  factors: readonly FactorEntry[],
  rows: readonly RecognizedRow[],
  catalog: FactorCatalog,
): { factors: FactorEntry[]; duplicates: number } {
  const fresh = rows.map((r) => suggestFactorName({ ...r, id: createId('r') }, catalog));
  return mergeFactors([...factors, ...fresh], catalog);
}

/** 사용자가 고친 줄은 직접 넣은 줄로 본다(화면을 다시 읽어도 바뀌지 않게) */
export const markEdited = (before: readonly FactorEntry[], after: readonly FactorEntry[]) =>
  after.map((f) => (before.includes(f) ? f : { ...f, origin: 'manual' as const }));
