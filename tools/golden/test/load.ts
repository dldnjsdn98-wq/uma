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

/**
 * 현행 판정 재현용: 현행은 '같은 스킬의 다른 분기가 먼저 발동' 조건을 뜻 없는 동적 조건으로 읽었다.
 * 키를 판정이 모르는 이름으로 바꿔, 먼저 발동할 분기가 맞지 않으면 불일치로 보는 규칙(D44)만 끈다.
 */
export const withoutFollowRule = <
  T extends { conditionGroups: readonly { precondition: string; condition: string }[] },
>(
  skill: T,
): T => {
  const hide = (expr: string) => expr.replaceAll('is_activate_other_skill_detail', 'other_detail');
  return {
    ...skill,
    conditionGroups: skill.conditionGroups.map((g) => ({
      precondition: hide(g.precondition),
      condition: hide(g.condition),
    })),
  };
};
