/** 테스트 전용: 저장소의 생성 데이터·골든 파일을 읽는다(node). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { CompetitionsFile, SkillDetailsFile, SkillIndexFile } from '@uma/schema/data';

const root = fileURLToPath(new URL('../../../', import.meta.url));
export const readJson = <T>(rel: string): T => JSON.parse(readFileSync(root + rel, 'utf8')) as T;

export const skillIndexFile = () =>
  readJson<SkillIndexFile>('packages/data/generated/skills/index.json');
export const skillDetailsFile = () =>
  readJson<SkillDetailsFile>('packages/data/generated/skills/details.json');
export const competitionsFile = () =>
  readJson<CompetitionsFile>('packages/data/generated/competitions.json');
