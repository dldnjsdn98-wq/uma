/**
 * 스킬 습득 화면에서 테두리를 그릴 줄 고르기(TRN-12). 순수 계산: 인식기가 준 줄(원문 이름·자리)과 목표 등급·획득 상태만 본다.
 */
import type { NormRect, TrainingSkillRow } from '@uma/schema/capture';
import type { SkillGrade } from '@uma/schema/goal';
import type { SkillDictionary } from './catalog.ts';

/**
 * 줄 이름이 사전과 이만큼 맞아야 그린다. 힌트 표(0.7)보다 엄격하다: 목록 중간부터 추적하면 줄 간격이 어긋날 수 있는데,
 * 이름을 또렷이 읽었으면 이름 칸이 제자리에 있다는 뜻이기도 하다
 */
export const OUTLINE_MATCH_MIN = 0.9;

export interface SkillOutline {
  skillId: string;
  /** 필수 스킬 / 목표(핵심) 스킬 */
  tone: 'required' | 'target';
  /** 캡처한 프레임 기준 자리 */
  rect: NormRect;
}

export function skillOutlines(
  rows: readonly TrainingSkillRow[],
  o: {
    skills: SkillDictionary | null;
    gradeOf: (skillId: string) => SkillGrade | null;
    /** 이미 배운 스킬에는 그리지 않는다 */
    acquired: (skillId: string) => boolean;
  },
): SkillOutline[] {
  const out: SkillOutline[] = [];
  for (const r of rows) {
    const hit = r.sure && r.name ? o.skills?.match(r.name) : null;
    if (!hit || hit.ambiguous || hit.score < OUTLINE_MATCH_MIN || o.acquired(hit.skill.id))
      continue;
    const grade = o.gradeOf(hit.skill.id);
    if (grade !== 'required' && grade !== 'core') continue;
    out.push({
      skillId: hit.skill.id,
      tone: grade === 'required' ? 'required' : 'target',
      rect: r.rect,
    });
  }
  return out;
}
