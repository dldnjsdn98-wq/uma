/**
 * 리뷰 I1(T13 #157): 육성 힌트 표의 필요 Pt가 ×(디버프·페널티) 하위 단계를 더하지 않는지(실제 생성 파일).
 * 힌트 표는 domain/budget `autoCost`를 쓰고, 스킬 계열 사전에 상세(harm)가 있어야 ×를 가린다(data.ts가 상세를 넘긴다).
 */
import { describe, expect, it } from 'vitest';
import { autoCost } from '@uma/domain/budget';
import { buildSkillIndex } from '@uma/domain/skills';
import { SkillDetailsFile, SkillIndexFile } from '@uma/schema/data';
import detailsJson from '../../../data/generated/skills/details.json';
import indexJson from '../../../data/generated/skills/index.json';

const index = SkillIndexFile.parse(indexJson);
const details = SkillDetailsFile.parse(detailsJson);

describe('힌트 표 필요 Pt: × 하위 단계 제외', () => {
  it('시계(우) 방향○(200012)은 힌트 Lv0에서 90(× 50을 더하지 않음)', () => {
    const tiers = buildSkillIndex(index, details);
    expect(autoCost({ skillId: '200012', hintLv: 0 }, [], tiers, 0)).toBe(90);
  });
});
