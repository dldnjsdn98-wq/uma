/** 이 기능이 쓰는 데이터(T01 로더 + 공략 로더). 한 번 불러와 캐시한다. */
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import type { Competition, GuideFile } from '@uma/schema/data';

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
