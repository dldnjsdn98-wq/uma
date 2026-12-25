/** 키운 정보 저장(FAC-12). 개체를 지우는 일과 엇갈리지 않게 차례로 처리한다 */
import { IntentError } from '@uma/core';
import { mergeRaising, type MergedRaising } from '@uma/domain/factors';
import type { IntentPayload } from '@uma/schema';
import { FactorRaising, FactorRaisingInput, type FactorIndividual } from '@uma/schema/factors';
import type { KeyedStore } from '@uma/storage';
import { inOrder } from './reroll/queue.ts';

export interface RaisingDeps {
  individuals: KeyedStore<FactorIndividual>;
  raisings: KeyedStore<FactorRaising>;
  now?: () => Date;
}

/** 백업에 담는 모양 */
export interface RaisingRecord {
  individualId: string;
  raising: FactorRaising;
}

const LINK = 'factors.linkRaising';

/** 화면에서 고친 키운 정보 저장. 통째로 바꾼다(비운 칸도 그대로 비운다) */
export const saveRaising = (deps: RaisingDeps, payload: IntentPayload<typeof LINK>) =>
  write(deps, payload, false);

/** intent `factors.linkRaising`. 보낸 쪽이 모르는 칸은 앞서 넣은 값을 남긴다(D170) */
export const linkRaising = (deps: RaisingDeps, payload: IntentPayload<typeof LINK>) =>
  write(deps, payload, true);

function write(
  deps: RaisingDeps,
  payload: IntentPayload<typeof LINK>,
  keep: boolean,
): Promise<void> {
  return inOrder(async () => {
    const { individualId } = payload;
    const parsed = FactorRaisingInput.safeParse(payload.raising);
    if (!parsed.success) throw new IntentError('키운 정보의 형식이 잘못됐습니다', LINK);
    const known = new Set((await deps.individuals.list()).map((e) => e.id));
    if (!known.has(individualId)) throw new IntentError('개체를 찾을 수 없습니다', LINK);
    const input = parsed.data;
    if (input.parents.includes(individualId))
      throw new IntentError('자기 자신은 부모로 고를 수 없습니다', LINK);
    const next = {
      ...input,
      parents: knownParents(input.parents, (id) => known.has(id)),
      hintSkillIds: [...new Set(input.hintSkillIds)],
    };
    const old = keep ? await deps.raisings.get(individualId) : undefined;
    await deps.raisings.put(individualId, {
      ...(old ? previewRaising(old, next, (id) => known.has(id)).raising : next),
      updatedAt: (deps.now ?? (() => new Date()))().toISOString(),
    });
  });
}

const knownParents = (parents: readonly (string | null)[], known: (id: string) => boolean) =>
  parents.map((p) => (p !== null && known(p) ? p : null));

/** 연결하면 될 값과 앞의 값이 남는 칸. 지워진 부모는 남기지 않는다 */
export const previewRaising = (
  prev: FactorRaisingInput | undefined,
  next: FactorRaisingInput,
  known: (id: string) => boolean,
): MergedRaising =>
  mergeRaising(prev && { ...prev, parents: knownParents(prev.parents, known) }, next);

/** 키운 정보를 비운다. 이 개체를 부모로 가리키는 칸은 그대로 두고 읽을 때 '없음'으로 본다 */
export const clearRaising = (
  deps: Pick<RaisingDeps, 'raisings'>,
  individualId: string,
): Promise<void> => inOrder(() => deps.raisings.delete(individualId));

export const listRaisings = async (deps: Pick<RaisingDeps, 'raisings'>): Promise<RaisingRecord[]> =>
  (await deps.raisings.list()).map((e) => ({ individualId: e.id, raising: e.value }));

/** 백업 값 검사. 백업에 없는 개체의 것은 버린다 */
export function parseRaisings(list: unknown, individualIds: ReadonlySet<string>): RaisingRecord[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new Error('키운 정보 백업 형식이 잘못됐습니다');
  const out = new Map<string, FactorRaising>();
  for (const x of list as Partial<RaisingRecord>[]) {
    const raising = FactorRaising.parse(x?.raising);
    if (typeof x.individualId === 'string' && individualIds.has(x.individualId))
      out.set(x.individualId, raising);
  }
  return [...out].map(([individualId, raising]) => ({ individualId, raising }));
}

/** 백업의 키운 정보로 바꾼다(없는 백업이면 비운다) */
export const restoreRaisings = (
  deps: Pick<RaisingDeps, 'raisings'>,
  list: readonly RaisingRecord[],
): Promise<void> =>
  inOrder(async () => {
    await deps.raisings.clear();
    for (const r of list) await deps.raisings.put(r.individualId, r.raising);
  });
