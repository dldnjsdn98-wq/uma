/** 인자 사전 데이터(T01 로더). 한 번 불러와 캐시한다. */
import { createDataClient, fetchFromBaseUrl, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { buildFactorCatalog, type FactorCatalog } from '@uma/domain/factors';
import type { GuideFile } from '@uma/schema/data';

let client: DataClient | null = null;
/** 이 기능의 데이터 로더(파일마다 한 번만 읽는다) */
export const data = (): DataClient =>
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

const guides = new Map<string, Promise<GuideFile[]>>();
/** 대회 공략(T08). 대회별로 한 번 읽고, 실패하면 캐시하지 않는다 */
export function loadGuides(eventId: string): Promise<GuideFile[]> {
  let p = guides.get(eventId);
  if (!p) {
    p = data()
      .guides(eventId)
      .catch((e: unknown) => {
        guides.delete(eventId);
        throw e;
      });
    guides.set(eventId, p);
  }
  return p;
}
