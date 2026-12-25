/** 이 기능이 쓰는 데이터(T01 로더): 스킬 인덱스(이름·비용·계열·단계). 한 번 불러와 캐시한다. */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl, type DataClient } from '@uma/data';
import type { GuideFile } from '@uma/schema/data';
import { buildNameDictionary, type NameDictionary } from '@uma/domain/budget';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import { DATA_BASE } from '@uma/runtime';

let client: DataClient | null = null;
const data = (): DataClient =>
  (client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) }));

/**
 * 스킬 획득 화면에 나올 수 있는 스킬. 계승 스킬은 자료에 비용이 아직 없어도 넣는다(화면에서 읽은 비용을 쓴다, D189).
 * 비용 없는 나머지(고유·진화·시나리오)는 이 화면에서 살 수 없다. 고유와 이름이 같으면 계승이 골라진다
 */
export const isPurchasable = (s: { cost: number | null; inherited: boolean }): boolean =>
  s.cost != null || s.inherited;

export interface BudgetData {
  index: SkillIndex;
  /** 구입 화면 이름 사전(구입 가능 + 계승 스킬) */
  names: NameDictionary;
}

/** 불러온 데이터(없으면 null). 계산 시그널이 읽는다 */
export const budgetData = signal<BudgetData | null>(null);

let loading: Promise<BudgetData> | null = null;
let descriptions: Promise<ReadonlyMap<string, string>> | null = null;
export function loadData(): Promise<BudgetData> {
  // 상세를 함께 넣어야 자기 페널티 단계(×·서투름)를 가려 상위 단계 비용에서 뺄 수 있다
  loading ??= Promise.all([data().load('skillIndex'), data().load('skillDetails')])
    .then(([file, details]) => {
      const index = buildSkillIndex(file, details);
      descriptions ??= Promise.resolve(new Map(details.items.map((x) => [x.id, x.description])));
      const d = { index, names: buildNameDictionary(index.all.filter(isPurchasable)) };
      budgetData.value = d;
      return d;
    })
    .catch((e: unknown) => {
      loading = null;
      throw e;
    });
  return loading;
}

/** 공략 본문(우선순위용). 실패하거나 아직이면 null — 그때는 가치만으로 계산한다 */
export const budgetGuides = signal<readonly GuideFile[] | null>(null);
let guidesRequested = false;
/** 공략을 읽는다. 실패하면 다음 호출(화면을 다시 열 때) 때 다시 읽는다 */
export function requestGuides(): void {
  if (guidesRequested || budgetGuides.value) return;
  guidesRequested = true;
  data()
    .guides()
    .then(
      (g) => (budgetGuides.value = g),
      () => (guidesRequested = false),
    );
}

/** 스킬 설명(상세 파일). loadData가 같이 읽고, 그 전에 열리면 따로 읽는다 */
export function loadDescriptions(): Promise<ReadonlyMap<string, string>> {
  descriptions ??= data()
    .load('skillDetails')
    .then((f) => new Map(f.items.map((d) => [d.id, d.description])))
    .catch((e: unknown) => {
      descriptions = null;
      throw e;
    });
  return descriptions;
}
