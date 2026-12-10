/** 이 기능이 쓰는 데이터(T01 로더). 한 번 불러와 캐시한다. */
import { createDataClient, fetchFromBaseUrl, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import type { CatalogView } from '@uma/data';
import type { CompetitionsFile, FactorDetailsFile } from '@uma/schema/data';

let client: DataClient | null = null;
export function data(): DataClient {
  client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  return client;
}

export interface SkillsData {
  index: SkillIndex;
  competitions: CompetitionsFile['items'];
}

let skillsData: Promise<SkillsData> | null = null;
/** 스킬 인덱스(상세 포함: 디버프·페널티 분류에 필요)와 대회 목록 */
export function loadSkillsData(): Promise<SkillsData> {
  skillsData ??= Promise.all([
    data().load('skillIndex'),
    data().load('skillDetails'),
    data().load('competitions'),
  ])
    .then(([idx, details, comps]) => ({
      index: buildSkillIndex(idx, details),
      competitions: comps.items,
    }))
    .catch((e: unknown) => {
      skillsData = null;
      throw e;
    });
  return skillsData;
}

export const loadDetails = () => data().load('skillDetails');
export const loadCatalog = (): Promise<CatalogView> => data().catalog();
export const loadFactors = (): Promise<FactorDetailsFile> => data().load('factorDetails');
export const loadMargins = (courseKey: string) => data().margins(courseKey);
