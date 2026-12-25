/** 테스트 전용: 저장소의 생성 데이터·골든 파일을 읽는다(node). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type {
  CompetitionsFile,
  CourseFile,
  FactorCatalogFile,
  FactorDetailsFile,
  MarginsFile,
  SkillDetailsFile,
  SkillIndexFile,
} from '@uma/schema/data';

const root = fileURLToPath(new URL('../../../', import.meta.url));
export const readJson = <T>(rel: string): T => JSON.parse(readFileSync(root + rel, 'utf8')) as T;

export const skillIndexFile = () =>
  readJson<SkillIndexFile>('packages/data/generated/skills/index.json');
export const skillDetailsFile = () =>
  readJson<SkillDetailsFile>('packages/data/generated/skills/details.json');
export const competitionsFile = () =>
  readJson<CompetitionsFile>('packages/data/generated/competitions.json');

export const factorFiles = () => ({
  details: readJson<FactorDetailsFile>('packages/data/generated/factor-details.json').items,
  catalog: readJson<FactorCatalogFile>('packages/data/generated/factor-catalog.json'),
});

export const tryRead = <T>(rel: string): T | null => {
  try {
    return readJson<T>(rel);
  } catch {
    return null;
  }
};

/** 코스와 수집 마신차(없는 코스면 null) */
export const courseFiles = (key: string | null | undefined) => ({
  course: key
    ? (tryRead<CourseFile>(`packages/data/generated/courses/${key}.json`)?.course ?? null)
    : null,
  margins: key ? tryRead<MarginsFile>(`packages/data/generated/margins/${key}.json`) : null,
});
