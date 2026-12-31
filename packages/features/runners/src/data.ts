/** 이 기능이 쓰는 데이터(T01 로더). 한 번 불러와 캐시한다 */
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import { buildSkillDictionary, type SkillDictionary } from '@uma/domain/training';
import { DATA_BASE } from '@uma/runtime';
import type { Course, GuideFile, SkillDetail } from '@uma/schema/data';

let client: DataClient | null = null;
const data = (): DataClient =>
  (client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) }));

export interface RunnersData {
  catalog: CatalogView;
  index: SkillIndex;
  details: ReadonlyMap<string, SkillDetail>;
  /** 스킬 이름 사전(한국어 명칭이 있는 것) */
  names: SkillDictionary;
}

let cached: Promise<RunnersData> | null = null;
export function loadRunnersData(): Promise<RunnersData> {
  cached ??= Promise.all([data().catalog(), data().load('skillIndex'), data().load('skillDetails')])
    .then(([catalog, file, details]) => {
      const index = buildSkillIndex(file, details);
      return {
        catalog,
        index,
        details: new Map(details.items.map((d) => [d.id, d])),
        names: buildSkillDictionary(index.all.filter((s) => s.localized)),
      };
    })
    .catch((e: unknown) => {
      cached = null;
      throw e;
    });
  return cached;
}

/** 목표 코스 형상. 못 읽으면 null(온존 판정만 빠진다) */
export const loadCourse = (courseKey: string): Promise<Course | null> =>
  data()
    .course(courseKey)
    .then((f) => f.course)
    .catch(() => null);

/** 대회의 공략 파일. 못 읽으면 빈 목록(목표의 등급을 그대로 쓴다) */
export const loadGuides = (eventId: string): Promise<readonly GuideFile[]> =>
  data()
    .guides(eventId)
    .catch(() => []);
