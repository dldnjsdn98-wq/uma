/** 이 기능이 쓰는 데이터(T01 로더 + 공략 로더). 한 번 불러와 캐시한다. */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import type { Competition, GuideFile, ScenarioGimmick, TrainingScenario } from '@uma/schema/data';

let client: DataClient | null = null;
function data(): DataClient {
  client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  return client;
}

export interface GuidesData {
  guides: GuideFile[];
  competitions: readonly Competition[];
  catalog: CatalogView;
}

let loaded: Promise<GuidesData> | null = null;
/** 모든 공략 본문(매니페스트 순서)·대회·카탈로그 */
export function loadGuidesData(): Promise<GuidesData> {
  loaded ??= Promise.all([data().guides(), data().load('competitions'), data().catalog()])
    .then(([guides, comps, catalog]) => ({ guides, competitions: comps.items, catalog }))
    .catch((e: unknown) => {
      loaded = null;
      throw e;
    });
  return loaded;
}

/** 공략 본문만(selector용, 카탈로그 없이). 읽은 뒤 guidesLoaded에 넣는다 */
export const guidesLoaded = signal<readonly GuideFile[] | null>(null);
let guidesRequested = false;
export function requestGuides(): void {
  if (guidesRequested) return;
  guidesRequested = true;
  data()
    .guides()
    .then(
      (g) => (guidesLoaded.value = g),
      () => (guidesRequested = false), // 실패하면 다음에 다시 읽는다
    );
}

/** 시나리오 기믹 공략(GDE-04, selector용). 읽은 뒤 gimmicksLoaded에 넣는다 */
export const gimmicksLoaded = signal<readonly ScenarioGimmick[] | null>(null);
let gimmicksRequested = false;
export function requestGimmicks(): void {
  if (gimmicksRequested) return;
  gimmicksRequested = true;
  data()
    .load('scenarioGimmicks')
    .then(
      (f) => (gimmicksLoaded.value = f.items),
      () => (gimmicksRequested = false), // 실패하면 다음에 다시 읽는다
    );
}

export interface ScenarioData {
  scenarios: readonly TrainingScenario[];
  gimmicks: readonly ScenarioGimmick[];
}

let scenarioData: Promise<ScenarioData> | null = null;
/** "시나리오" 탭: 시나리오 목록(TRN-01, T15)과 기믹 공략 */
export function loadScenarioData(): Promise<ScenarioData> {
  scenarioData ??= Promise.all([data().load('scenarios'), data().load('scenarioGimmicks')])
    .then(([s, g]) => ({ scenarios: s.items, gimmicks: g.items }))
    .catch((e: unknown) => {
      scenarioData = null;
      throw e;
    });
  return scenarioData;
}
