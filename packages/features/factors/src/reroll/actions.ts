/** 재획득 묶음 저장(FAC-11). 저장소를 주입받아 화면 없이 테스트한다 */
import { IntentError, createId } from '@uma/core';
import type { IntentPayload } from '@uma/schema';
import { FACTOR_LIMITS, FactorReroll, type FactorRerollRound } from '@uma/schema/factors';
import type { KeyedStore } from '@uma/storage';
import { buildFactorCatalog, mergeFactors, type FactorCatalog } from '@uma/domain/factors';
import { entriesFromInput, newIndividual, saveIndividual, type FactorDeps } from '../actions.ts';
import { mergeRound, withRound } from './edit.ts';
import { inOrder } from './queue.ts';

export interface RerollDeps {
  rerolls: KeyedStore<FactorReroll>;
  now?: () => Date;
}

/** 인자 사전을 못 불러왔을 때도 같은 이름은 합친다 */
const NO_CATALOG = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});

const nowIso = (deps: RerollDeps) => (deps.now ?? (() => new Date()))().toISOString();

/** 넘겨받은 회차 → 저장할 모양. 이름은 사전 후보로 고치고 같은 이름은 합친다 */
export function roundFromInput(
  input: { round: number; factors: readonly unknown[]; complete: boolean; source: string },
  catalog: FactorCatalog | null,
  at: string,
): FactorRerollRound {
  const rows = entriesFromInput(input.factors, input.source, catalog);
  return {
    round: input.round,
    factors: mergeFactors(rows, catalog ?? NO_CATALOG).factors,
    // 읽지 못해 버린 줄이 있으면 다 읽은 것으로 보지 않는다
    complete: input.complete && rows.length === input.factors.length,
    source: input.source,
    updatedAt: at,
  };
}

/** 저장하지 않은 새 묶음. 상한을 넘으면 오류 */
async function newBundle(deps: RerollDeps, name?: string): Promise<FactorReroll> {
  if ((await deps.rerolls.list()).length >= FACTOR_LIMITS.rerolls)
    throw new Error(`재획득 묶음은 최대 ${FACTOR_LIMITS.rerolls}개입니다`);
  const at = nowIso(deps);
  return {
    id: createId('rr'),
    name: name?.trim().slice(0, FACTOR_LIMITS.name) || '육성 결과',
    rounds: [],
    keptRound: null,
    individualId: null,
    createdAt: at,
    updatedAt: at,
  };
}

/** intent `factors.addRerollRound` */
export function addRerollRound(
  deps: RerollDeps,
  payload: IntentPayload<'factors.addRerollRound'>,
  catalog: FactorCatalog | null,
): Promise<{ rerollId: string }> {
  return inOrder(async () => {
    const at = nowIso(deps);
    const source = (payload.source || 'intent').slice(0, 40);
    let bundle: FactorReroll | undefined;
    if (payload.rerollId !== undefined) {
      bundle = await deps.rerolls.get(payload.rerollId);
      if (!bundle)
        throw new IntentError('재획득 묶음을 찾을 수 없습니다', 'factors.addRerollRound');
    } else bundle = await newBundle(deps, payload.name);
    const read = roundFromInput({ ...payload, source }, catalog, at);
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

/** 새 묶음(회차 없음) */
export function createReroll(deps: RerollDeps, name: string): Promise<FactorReroll> {
  return inOrder(async () => {
    const next = await newBundle(deps, name);
    await deps.rerolls.put(next.id, next);
    return next;
  });
}

/** 저장된 묶음을 읽어 고쳐 쓴다. 화면이 들고 있던 옛 값으로 덮지 않게 바꿀 내용은 함수로 받는다 */
export function updateReroll(
  deps: RerollDeps,
  id: string,
  change: (r: FactorReroll) => FactorReroll,
): Promise<void> {
  return inOrder(async () => {
    const cur = await deps.rerolls.get(id);
    if (!cur) throw new Error('재획득 묶음을 찾을 수 없습니다');
    const next = change(cur);
    if (next === cur) return;
    await deps.rerolls.put(id, FactorReroll.parse({ ...next, updatedAt: nowIso(deps) }));
  });
}

export const removeReroll = (deps: RerollDeps, id: string): Promise<void> =>
  inOrder(() => deps.rerolls.delete(id));

/** 남긴 회차를 개체로 등록하고 묶음에 적는다. 이미 등록한 개체가 있으면 그것을 돌려준다 */
export function registerKept(deps: FactorDeps, id: string): Promise<string> {
  return inOrder(async () => {
    const cur = await deps.rerolls.get(id);
    const kept = cur?.rounds.find((r) => r.round === cur.keptRound);
    if (!cur || !kept) throw new Error('남긴 회차가 없습니다');
    if (cur.individualId && (await deps.individuals.get(cur.individualId))) return cur.individualId;
    const { id: individualId } = await saveIndividual(
      deps,
      newIndividual(deps, { name: cur.name, factors: kept.factors, source: 'reroll' }),
    );
    await deps.rerolls.put(id, { ...cur, individualId, updatedAt: nowIso(deps) });
    return individualId;
  });
}
