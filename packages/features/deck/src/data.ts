/** 이 기능이 쓰는 데이터(T01 로더). 한 번 불러와 캐시한다. */
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import type { SupportPerformanceSlim } from '@uma/schema/data';

let client: DataClient | null = null;
function data(): DataClient {
  client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  return client;
}

export interface DeckData {
  catalog: CatalogView;
  index: SkillIndex;
  performance: readonly SupportPerformanceSlim[];
}

let cached: Promise<DeckData> | null = null;
/** 카탈로그(카드·서포트)·스킬 인덱스·서포트 성능(슬림본) */
export function loadDeckData(): Promise<DeckData> {
  cached ??= Promise.all([
    data().catalog(),
    data().load('skillIndex'),
    data().load('supportPerformance'),
  ])
    .then(([catalog, idx, perf]) => ({
      catalog,
      index: buildSkillIndex(idx),
      performance: perf.items,
    }))
    .catch((e: unknown) => {
      cached = null;
      throw e;
    });
  return cached;
}
