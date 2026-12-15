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

export interface BudgetData {
  index: SkillIndex;
  /** 구입 화면 이름 사전(구입 가능 + 계승 스킬) */
  names: NameDictionary;
}

/** 불러온 데이터(없으면 null). 계산 시그널이 읽는다 */
export const budgetData = signal<BudgetData | null>(null);

let loading: Promise<BudgetData> | null = null;
export function loadData(): Promise<BudgetData> {
  loading ??= data()
    .load('skillIndex')
    .then((file) => {
      const index = buildSkillIndex(file);
      const d = { index, names: buildNameDictionary(index.all.filter((s) => s.cost != null)) };
      budgetData.value = d;
      return d;
    })
    .catch((e: unknown) => {
      loading = null;
      throw e;
    });
  return loading;
}

/** 테스트용: 데이터를 직접 넣는다 */
export function setBudgetData(d: BudgetData | null) {
  budgetData.value = d;
  loading = d ? Promise.resolve(d) : null;
}

/** 공략 본문(우선순위용). 실패하거나 아직이면 null — 그때는 가치만으로 계산한다 */
export const budgetGuides = signal<readonly GuideFile[] | null>(null);
let guidesRequested = false;
export function requestGuides(): void {
  if (guidesRequested) return;
  guidesRequested = true;
  data()
    .guides()
    .then(
      (g) => (budgetGuides.value = g),
      () => (guidesRequested = false), // 실패하면 다음 계산 때 다시 읽는다
    );
}

/** 스킬 설명(상세 파일, 1MB 넘음). 상세 패널을 처음 열 때만 불러온다 */
let descriptions: Promise<ReadonlyMap<string, string>> | null = null;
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
