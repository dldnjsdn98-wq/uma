/**
 * 계승 전용 표시(B12)를 개체와 따로 읽고 쓴다. 개체 레코드에는 표시가 없고, 읽을 때 `inheritOnly`로 붙인다.
 * 임시 입력의 표시는 저장된 개체의 것과 다를 수 있어 따로 둔다. 없으면 저장된 개체의 표시를 따른다.
 */
import type { FactorIndividual } from '@uma/schema/factors';
import type { KeyedStore, SingleStore } from '@uma/storage';
import { withInheritOnly } from './editor.ts';
import type { InheritOnlyMark } from './store.ts';

export interface MarkDeps {
  individuals: KeyedStore<FactorIndividual>;
  draft: SingleStore<{ individual: FactorIndividual | null; receiptsFor?: string }>;
  marks: KeyedStore<InheritOnlyMark>;
}

export const draftMarkKey = (individualId: string) => `draft:${individualId}`;

/** 저장된 모든 개체(표시를 붙여서) */
export async function readIndividuals(
  deps: Pick<MarkDeps, 'individuals' | 'marks'>,
): Promise<FactorIndividual[]> {
  const [list, marks] = await Promise.all([deps.individuals.list(), deps.marks.list()]);
  const on = new Set(marks.filter((e) => e.value.on).map((e) => e.id));
  return list.map((e) => withInheritOnly(e.value, on.has(e.id)));
}

export async function readIndividual(
  deps: Pick<MarkDeps, 'individuals' | 'marks'>,
  id: string,
): Promise<FactorIndividual | undefined> {
  const ind = await deps.individuals.get(id);
  return ind && withInheritOnly(ind, !!(await deps.marks.get(id))?.on);
}

export async function readDraft(deps: MarkDeps): Promise<FactorIndividual | null> {
  const { individual } = await deps.draft.get();
  if (!individual) return null;
  const { id } = individual;
  const mark = (await deps.marks.get(draftMarkKey(id))) ?? (await deps.marks.get(id));
  return withInheritOnly(individual, !!mark?.on);
}

/**
 * 표시를 적는다. 꺼도 지우지 않고 '꺼짐'으로 남긴다: 한 번이라도 손댄 개체인지 이것으로 안다.
 * 같은 개체가 임시 입력에 있으면 함께 바꾼다(이어서 저장할 때 옛 표시로 돌아가지 않게)
 */
export async function putMark(deps: MarkDeps, id: string, on: boolean): Promise<void> {
  await deps.marks.put(id, { on });
  if ((await deps.draft.get()).individual?.id === id)
    await deps.marks.put(draftMarkKey(id), { on });
}
