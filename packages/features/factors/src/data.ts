/** 인자 사전 데이터(T01 로더). 한 번 불러와 캐시한다. */
import { createDataClient, fetchFromBaseUrl, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { buildFactorCatalog, type FactorCatalog } from '@uma/domain/factors';

let client: DataClient | null = null;
const data = (): DataClient =>
  (client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) }));

let catalog: Promise<FactorCatalog> | null = null;
/** 스킬 인덱스 + 인자 도감 + 분류 사전 → 인자 사전 */
export function loadCatalog(): Promise<FactorCatalog> {
  catalog ??= Promise.all([
    data().load('skillIndex'),
    data().load('factorDetails'),
    data().load('factorCatalog'),
  ])
    .then(([skills, details, cat]) =>
      buildFactorCatalog({ skills: skills.items, details: details.items, catalog: cat }),
    )
    .catch((e: unknown) => {
      catalog = null;
      throw e;
    });
  return catalog;
}
