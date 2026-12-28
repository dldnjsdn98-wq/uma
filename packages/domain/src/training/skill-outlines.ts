/**
 * 스킬 습득 화면에서 테두리를 그릴 줄 고르기(TRN-12). 순수 계산: 인식기가 준 줄(원문 이름·자리)과 목표 등급·획득 상태만 본다.
 */
import type { NormRect, TrainingSkillRow } from '@uma/schema/capture';
import type { SkillGrade } from '@uma/schema/goal';
import { hintLvsForCost, type BudgetSkills } from '../budget/index.ts';
import type { SkillDictionary, SkillEntry } from './catalog.ts';
import { placeSkillLine } from './skill-line.ts';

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

interface RowRead {
  hintLv: number | null;
  cost: number | null;
}

/**
 * 줄의 스킬. 이름이 흐리면 힌트 Lv과 비용까지 그 스킬에만 맞을 때만 정한다(D377): 네 글자 이름은 한 글자만 잘못 읽어도 0.75라
 * 이름만으로는 늘 빠진다. 비용까지 맞으면 줄 자리도 맞다
 */
function skillOf(
  name: string,
  read: RowRead | undefined,
  skills: SkillDictionary,
  tiers: BudgetSkills | null | undefined,
): SkillEntry | null {
  const hit = skills.match(name);
  if (hit && !hit.ambiguous && hit.score >= OUTLINE_MATCH_MIN) return hit.skill;
  if (!hit || !tiers || read?.cost == null || read.hintLv == null) return null;
  const placed = placeSkillLine({ name, ...read }, skills, tiers);
  if (!placed?.sure || placed.hintLv == null) return null;
  const priced = hintLvsForCost(tiers, placed.skill.id, read.cost).includes(placed.hintLv);
  return priced ? placed.skill : null;
}

export function skillOutlines(
  rows: readonly TrainingSkillRow[],
  o: {
    skills: SkillDictionary | null;
    gradeOf: (skillId: string) => SkillGrade | null;
    /** 이미 배운 스킬에는 그리지 않는다 */
    acquired: (skillId: string) => boolean;
    /** 비용으로 확인할 때 쓴다. 없으면 이름만 본다 */
    tiers?: BudgetSkills | null;
    /** 그 줄(key)에서 읽은 힌트 Lv과 비용 */
    readOf?: (key: string) => RowRead | undefined;
  },
): SkillOutline[] {
  const out: SkillOutline[] = [];
  for (const r of rows) {
    const skill =
      r.sure && r.name && o.skills ? skillOf(r.name, o.readOf?.(r.key), o.skills, o.tiers) : null;
    if (!skill || o.acquired(skill.id)) continue;
    const grade = o.gradeOf(skill.id);
    if (grade !== 'required' && grade !== 'core') continue;
    out.push({
      skillId: skill.id,
      tone: grade === 'required' ? 'required' : 'target',
      rect: r.rect,
    });
  }
  return out;
}
