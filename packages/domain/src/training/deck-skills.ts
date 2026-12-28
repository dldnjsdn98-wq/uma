/**
 * 덱 카드·인자별 스킬 보기(TRN-09). 덱 칸 하나(육성마·서포트·부모)의 스킬 목록과 칸마다의 지금 상태
 * (힌트 Lv·획득·목표 등급)를 만든다. 순수 함수: 카드 데이터·인자 개체·목표 등급은 부르는 쪽이 넘긴다.
 */
import type { SkillDictionary } from './catalog.ts';
import type { TrainingState } from './session-types.ts';

/** 스킬이 그 칸에 들어온 길 */
export type DeckSkillSource =
  | 'hint' // 서포트 힌트 스킬
  | 'event' // 서포트·육성마 이벤트 스킬
  | 'unique' // 육성마 고유
  | 'innate' // 육성마 초기
  | 'awakening' // 육성마 각성
  | 'factor'; // 부모 흰 인자

export interface DeckSkillRow {
  skillId: string;
  source: DeckSkillSource;
  /** 지금 힌트 Lv(없으면 0) */
  hintLv: number;
  acquired: boolean;
  /** 획득을 사용자가 직접 정했는지 */
  manual: boolean;
  /** 부모 흰 인자의 별 수(그 밖은 없음) */
  stars?: number | null;
}

/** 덱 칸 하나 */
export type DeckSlotRef =
  { kind: 'trainee' } | { kind: 'support'; index: number } | { kind: 'parent'; index: 0 | 1 };

export interface SupportSkills {
  hintSkills: readonly string[];
  eventSkills: readonly string[];
}

export interface CardSkills {
  skills: {
    unique: readonly string[];
    innate: readonly string[];
    awakening: readonly string[];
    event: readonly string[];
  };
}

/** 부모 흰 인자(스킬 id로 대조된 것만) */
export interface ParentSkillFactor {
  skillId: string;
  stars: number | null;
}

const row = (s: TrainingState, skillId: string, source: DeckSkillSource): DeckSkillRow => {
  const a = s.acquired[skillId];
  return {
    skillId,
    source,
    hintLv: s.hints[skillId]?.hintLv ?? 0,
    acquired: a?.acquired ?? false,
    manual: a?.manual ?? false,
  };
};

/** 같은 스킬이 여러 길로 들어오면 앞의 길 하나만(목록 순서 유지) */
function unique(rows: DeckSkillRow[]): DeckSkillRow[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.skillId) ? false : (seen.add(r.skillId), true)));
}

/** 서포트: 힌트 스킬 → 이벤트 스킬 */
export function supportSkillRows(s: TrainingState, support: SupportSkills): DeckSkillRow[] {
  return unique([
    ...support.hintSkills.map((id) => row(s, id, 'hint')),
    ...support.eventSkills.map((id) => row(s, id, 'event')),
  ]);
}

/** 육성마: 고유 → 초기 → 각성 → 이벤트 */
export function traineeSkillRows(s: TrainingState, card: CardSkills): DeckSkillRow[] {
  const k = card.skills;
  return unique([
    ...k.unique.map((id) => row(s, id, 'unique')),
    ...k.innate.map((id) => row(s, id, 'innate')),
    ...k.awakening.map((id) => row(s, id, 'awakening')),
    ...k.event.map((id) => row(s, id, 'event')),
  ]);
}

/** 부모 흰 인자(연결한 개체에서 스킬로 대조된 것). 별이 많은 것 먼저 */
export function parentSkillRows(
  s: TrainingState,
  factors: readonly ParentSkillFactor[],
): DeckSkillRow[] {
  const best = new Map<string, number | null>();
  for (const f of factors) {
    const cur = best.get(f.skillId);
    if (cur === undefined || (f.stars ?? 0) > (cur ?? 0)) best.set(f.skillId, f.stars);
  }
  return [...best]
    .map(([id, stars]) => ({ ...row(s, id, 'factor'), stars }))
    .sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0));
}

/** 목록 요약(아이콘 옆 숫자): 힌트가 있는 스킬 수·획득 수·전체 */
export function skillRowsSummary(rows: readonly DeckSkillRow[]): {
  total: number;
  hinted: number;
  acquired: number;
} {
  return {
    total: rows.length,
    hinted: rows.filter((r) => r.hintLv > 0).length,
    acquired: rows.filter((r) => r.acquired).length,
  };
}

/** 인자 개체의 인자 하나(필요한 칸만) */
export interface FactorLike {
  name: string;
  stars: number | null;
  /** 사용자가 고른 분류(흰 인자 = 'skill') */
  category?: string;
  /** 사진 카드 색(청·적·녹). 흰 인자는 없음 */
  colorCategory?: string;
}

/**
 * 인자 개체 → 부모 흰 인자(스킬 id). 분류가 흰 인자이거나, 분류·색이 없고 이름이 스킬 이름과 거의 같을 때(0.85 이상, 애매하지 않음)만.
 * 청·적·녹(색 있음)과 다른 분류는 뺀다. 추정으로 채우지 않는다(연결한 개체의 인자만)
 */
export function parentSkillFactors(
  factors: readonly FactorLike[],
  skills: SkillDictionary,
): ParentSkillFactor[] {
  const out: ParentSkillFactor[] = [];
  for (const f of factors) {
    if (f.colorCategory) continue;
    if (f.category && f.category !== 'skill') continue;
    const m = skills.match(f.name);
    if (!m || m.ambiguous || m.score < 0.85) continue;
    out.push({ skillId: m.skill.id, stars: f.stars });
  }
  return out;
}
