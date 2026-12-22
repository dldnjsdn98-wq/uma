/** 재획득 묶음 저장(FAC-11). 저장소를 주입받아 화면 없이 테스트한다 */
import { createId } from '@uma/core';
import type { IntentPayload } from '@uma/schema';
import {
  FACTOR_LIMITS,
  FactorReroll,
  type FactorEntry,
  type FactorRerollRound,
} from '@uma/schema/factors';
import type { KeyedStore } from '@uma/storage';
import { mergeFactors, normalizeFactorName, type FactorCatalog } from '@uma/domain/factors';
import { entriesFromInput } from '../actions.ts';

export interface RerollDeps {
  rerolls: KeyedStore<FactorReroll>;
  now?: () => Date;
}

/** 사용자가 확인했거나 직접 넣은 줄. 다시 읽은 값으로 바꾸지 않는다 */
const isUserRow = (f: FactorEntry) => f.reviewed || f.origin !== 'intent';

/** 같은 회차를 다시 읽은 결과를 합친다. 끝까지 읽었으면 이전 인식 줄은 버리고, 아니면 못 읽은 줄을 남긴다 */
export function mergeRound(
  old: FactorRerollRound | undefined,
  next: FactorRerollRound,
): FactorRerollRound {
  if (!old) return next;
  const read = new Set(next.factors.map((f) => normalizeFactorName(f.name)));
  const kept = old.factors.filter(
    (f) => isUserRow(f) || (!next.complete && !read.has(normalizeFactorName(f.name))),
  );
  const keptNames = new Set(kept.map((f) => normalizeFactorName(f.name)));
  return {
    ...next,
    factors: [...kept, ...next.factors.filter((f) => !keptNames.has(normalizeFactorName(f.name)))],
    complete: old.complete || next.complete,
  };
}

/** 회차 하나를 넣거나 바꾼다(회차 순서 유지) */
export const withRound = (rounds: readonly FactorRerollRound[], next: FactorRerollRound) =>
  [...rounds.filter((r) => r.round !== next.round), next].sort((a, b) => a.round - b.round);

// 회차가 연달아 와도 앞의 것이 빠지지 않게 차례로 저장한다
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(run: () => Promise<T>): Promise<T> {
  const done = queue.then(run);
  queue = done.catch(() => undefined);
  return done;
}

/** intent `factors.addRerollRound` */
export function addRerollRound(
  deps: RerollDeps,
  payload: IntentPayload<'factors.addRerollRound'>,
  catalog: FactorCatalog | null,
): Promise<{ rerollId: string }> {
  return inOrder(async () => {
    const at = (deps.now ?? (() => new Date()))().toISOString();
    const source = (payload.source || 'intent').slice(0, 40);
    let bundle: FactorReroll | undefined;
    if (payload.rerollId !== undefined) {
      bundle = await deps.rerolls.get(payload.rerollId);
      if (!bundle) throw new Error('재획득 묶음을 찾을 수 없습니다');
    } else if ((await deps.rerolls.list()).length >= FACTOR_LIMITS.rerolls)
      throw new Error(`재획득 묶음은 최대 ${FACTOR_LIMITS.rerolls}개입니다`);
    bundle ??= {
      id: createId('rr'),
      name: payload.name?.trim().slice(0, FACTOR_LIMITS.name) || '육성 결과',
      rounds: [],
      keptRound: null,
      individualId: null,
      createdAt: at,
      updatedAt: at,
    };
    const rows = entriesFromInput(payload.factors, source, catalog);
    const read: FactorRerollRound = {
      round: payload.round,
      factors: catalog ? mergeFactors(rows, catalog).factors : rows,
      complete: payload.complete,
      source,
      updatedAt: at,
    };
    const old = bundle.rounds.find((r) => r.round === read.round);
    const next = FactorReroll.parse({
      ...bundle,
      rounds: withRound(bundle.rounds, mergeRound(old, read)),
      updatedAt: at,
    });
    await deps.rerolls.put(next.id, next);
    return { rerollId: next.id };
  });
}
