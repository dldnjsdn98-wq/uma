/** 이 기능이 쓰는 데이터(T01 로더). 한 번 불러와 캐시한다. */
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { buildAffinityIndex, type AffinityIndex } from '@uma/domain/affinity';
import { buildFactorCatalog, type FactorCatalog } from '@uma/domain/factors';
import { mergeInheritedSkills, type InheritedChoice } from '@uma/domain/lineage-search';
import type { AffinityFile } from '@uma/schema/data';

let client: DataClient | null = null;
const data = (): DataClient =>
  (client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) }));

export interface PlannerData {
  catalog: CatalogView;
  affinityFile: AffinityFile;
  affinity: AffinityIndex;
  inherited: readonly InheritedChoice[];
  /** 스킬 id → 이름 */
  skillName: (id: string) => string;
  /** 흰 인자가 되는 스킬 */
  factorEligible: (id: string) => boolean;
  /** Worker 데이터 캐시 키 */
  version: string;
}

let cached: Promise<PlannerData> | null = null;
export function loadPlannerData(): Promise<PlannerData> {
  cached ??= Promise.all([
    data().catalog(),
    data().load('affinity'),
    data().load('inheritedSkills'),
    data().load('skillIndex'),
  ])
    .then(([catalog, affinityFile, inherited, skills]) => {
      const names = new Map(skills.items.map((s) => [s.id, s.name]));
      const eligible = new Set(skills.items.filter((s) => s.factorEligible).map((s) => s.id));
      return {
        catalog,
        affinityFile,
        affinity: buildAffinityIndex(affinityFile),
        inherited: mergeInheritedSkills(inherited.items),
        skillName: (id: string) => names.get(id) ?? id,
        factorEligible: (id: string) => eligible.has(id),
        version: `${catalog.cards.length}:${affinityFile.items.length}`,
      };
    })
    .catch((e: unknown) => {
      cached = null;
      throw e;
    });
  return cached;
}

let factorCatalog: Promise<FactorCatalog> | null = null;
/** 실제 개체의 흰·녹 인자 이름 → 스킬(인자 사전) */
export function loadFactorCatalog(): Promise<FactorCatalog> {
  factorCatalog ??= Promise.all([
    data().load('skillIndex'),
    data().load('factorDetails'),
    data().load('factorCatalog'),
  ])
    .then(([skills, details, cat]) =>
      buildFactorCatalog({ skills: skills.items, details: details.items, catalog: cat }),
    )
    .catch((e: unknown) => {
      factorCatalog = null;
      throw e;
    });
  return factorCatalog;
}
