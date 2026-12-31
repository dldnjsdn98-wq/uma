/** 덱 카드·인자별 스킬(TRN-09): 세션 상태 → 덱 칸 9개. 순수 계산 */
import {
  parentSkillFactors,
  parentSkillRows,
  supportSkillRows,
  traineeSkillRows,
  type CardSkills,
  type DeckSkillRow,
  type DeckSlotRef,
  type FactorLike,
  type SkillDictionary,
  type SupportSkills,
  type TrainingState,
} from '@uma/domain/training';
import type { GoalProfile, SkillGrade } from '@uma/schema/goal';
import { gradeOf, isImportant } from './model.ts';

interface DeckSkillView extends DeckSkillRow {
  name: string;
  grade: SkillGrade | null;
  important: boolean;
}

export interface DeckSlotView {
  ref: DeckSlotRef;
  /** 카드 id(빈 칸 null) */
  id: string | null;
  /** 스킬 목록. 부모가 연결되지 않았으면 null("인자 정보 없음") */
  rows: DeckSkillView[] | null;
  /** 부모 칸에 연결한 인자 개체 id */
  linked: string | null;
  /** 그 개체의 이름 */
  linkedName?: string | undefined;
}

interface DeckSlotInput {
  state: TrainingState;
  card: (id: string) => CardSkills | undefined;
  support: (id: string) => SupportSkills | undefined;
  /** 연결한 인자 개체(없으면 undefined) */
  individual: (
    id: string,
  ) => { name?: string | undefined; factors: readonly FactorLike[] } | undefined;
  skills: SkillDictionary | null;
  profile: GoalProfile | null;
}

/**
 * 덱 줄의 칸 9개(육성마 1·서포트 6·부모 2)와 칸마다의 스킬(이름·힌트 Lv·획득·목표 등급).
 * 필요한 등급 스킬(필수·핵심)을 먼저, 그다음 원래 순서
 */
export function deckSlotViews(i: DeckSlotInput): DeckSlotView[] {
  const s = i.state;
  const view = (rows: DeckSkillRow[]): DeckSkillView[] =>
    rows
      .map((r) => {
        const grade = gradeOf(i.profile, r.skillId);
        return {
          ...r,
          name: i.skills?.byId(r.skillId)?.name ?? r.skillId,
          grade,
          important: isImportant(grade),
        };
      })
      .sort((a, b) => Number(b.important) - Number(a.important));
  const out: DeckSlotView[] = [];
  const t = s.deck.trainee;
  const card = t ? i.card(t) : undefined;
  out.push({
    ref: { kind: 'trainee' },
    id: t,
    rows: card ? view(traineeSkillRows(s, card)) : [],
    linked: null,
  });
  s.deck.supports.forEach((id, index) => {
    const sup = id ? i.support(id) : undefined;
    out.push({
      ref: { kind: 'support', index },
      id: id ?? null,
      rows: sup ? view(supportSkillRows(s, sup)) : [],
      linked: null,
    });
  });
  ([0, 1] as const).forEach((index) => {
    // 연결한 개체가 지워졌으면 연결 없음으로 본다(다시 고를 수 있게)
    const found = s.parentLinks[index] ? i.individual(s.parentLinks[index]!) : undefined;
    out.push({
      ref: { kind: 'parent', index },
      id: s.deck.parents[index] ?? null,
      rows:
        found && i.skills
          ? view(parentSkillRows(s, parentSkillFactors(found.factors, i.skills)))
          : null,
      linked: found ? s.parentLinks[index]! : null,
      linkedName: found?.name,
    });
  });
  return out;
}
