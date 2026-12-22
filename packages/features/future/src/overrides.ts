/**
 * 사용자 오버라이드(FUT-02·03) 보조: 목록 표시용 이름, 항목별 고치기 id.
 * 고치기는 대상마다 한 건(id가 대상에서 정해진다)이라 다시 고치면 덮어쓰고, 되돌리기는 그 한 건을 지운다.
 */
import type { FutureData } from './model.ts';
import type { FutureOverride } from './store.ts';

/**
 * 원래 값과 달라진 필드만(FUT-02·03 고치기). 바꾸지 않은 필드를 저장하면 예상일이 확정일로 굳고
 * 데이터 갱신·일정 보정을 따라가지 않으므로, 고치기 오버라이드에는 이 결과만 넣는다.
 */
export function changedFields<T extends object>(original: T, form: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(form) as (keyof T)[])
    if (JSON.stringify(form[k]) !== JSON.stringify(original[k])) out[k] = form[k];
  return out;
}

export const editIncomeId = (target: string): string => `edit-income-${target}`;
export const editBannerId = (target: string): string => `edit-banner-${target}`;

export type OverrideKindLabel = 'hidden' | 'edited' | 'added';

export interface OverrideRow {
  id: string;
  kind: OverrideKindLabel;
  /** 대상 이름(데이터에서 못 찾으면 id) */
  name: string;
}

/** 저장된 오버라이드 → 목록 행. 데이터 갱신으로 사라진 대상도 id로 남겨 지울 수 있게 한다 */
export function overrideRows(
  data: Pick<FutureData, 'income' | 'banners' | 'events'>,
  overrides: readonly FutureOverride[],
): OverrideRow[] {
  const names = new Map<string, string>([
    ...data.income.items.map((i) => [i.id, i.name] as const),
    ...data.banners.items.map((b) => [b.id, b.name] as const),
    ...data.events.items.map((e) => [e.id, e.name] as const),
    // 내가 추가한 항목을 숨긴 경우
    ...overrides.flatMap((o) =>
      o.kind === 'income' || o.kind === 'banner' ? [[o.id, o.name] as const] : [],
    ),
  ]);
  const order: Record<OverrideKindLabel, number> = { edited: 0, hidden: 1, added: 2 };
  return overrides
    .map((o): OverrideRow => {
      switch (o.kind) {
        case 'hide':
          return { id: o.id, kind: 'hidden', name: names.get(o.target) ?? o.target };
        case 'editIncome':
        case 'editBanner':
          return { id: o.id, kind: 'edited', name: names.get(o.target) ?? o.target };
        case 'income':
        case 'banner':
          return { id: o.id, kind: 'added', name: o.name };
      }
    })
    .sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name, 'ko'));
}
