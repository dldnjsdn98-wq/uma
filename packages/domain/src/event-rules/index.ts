/**
 * 대회 금지 스킬·금지 정책(DOM-06), 스킬의 해로운 효과 분류.
 * 순수 함수만 둔다.
 */
import type { BanPolicy, SkillDetail } from '@uma/schema/data';

/** 금지 목록 이름 비교용: NFKC, 공백·가운뎃점 제거, 소문자(현행 normalizeRuleSkill과 같다). */
export function normalizeRuleName(name: string): string {
  return String(name ?? '')
    .normalize('NFKC')
    .replace(/[\s·・･]/g, '')
    .toLowerCase();
}

/**
 * 스킬의 해로운 효과:
 * - `debuff`: 다른 주자에게 불리한 효과(타인 대상 감소, 흥분 유발)
 * - `penalty`: 자기에게 불리한 효과만 있는 스킬(×·서투름 등)
 */
export type SkillHarm = 'debuff' | 'penalty';

/** 금지 판정에 필요한 스킬 값 */
export interface RuleSkill {
  name: string;
  rarity: number;
  inherited: boolean;
  harm?: SkillHarm | null;
}

export interface RuleSource {
  banned?: readonly string[];
  banPolicy?: BanPolicy | null;
}

export interface EventRules {
  /** 원본 금지 목록(표시용) */
  banned: readonly string[];
  policy: BanPolicy | null;
  /** 디버프 금지 정책이면 이름 목록에 없어도 디버프 스킬을 금지한다 */
  banDebuffs: boolean;
  /** 정규화한 금지 이름 */
  bannedKeys: ReadonlySet<string>;
  /** 계승 버전만 금지되는 이름 */
  inheritedOnlyKeys: ReadonlySet<string>;
}

export const NO_RULES: EventRules = {
  banned: [],
  policy: null,
  banDebuffs: false,
  bannedKeys: new Set(),
  inheritedOnlyKeys: new Set(),
};

/**
 * 금지 정책이 디버프 금지인지. 데이터의 `forbidsDebuff` 플래그를 먼저 보고,
 * 플래그가 없을 때만 정책 이름("디버프 없음" 등)으로 판단한다(지시서 결정 기록 참고).
 */
export function banPolicyForbidsDebuff(policy: BanPolicy | null | undefined): boolean {
  if (!policy) return false;
  if (typeof policy.forbidsDebuff === 'boolean') return policy.forbidsDebuff;
  return /디버프/.test(policy.name);
}

export function eventRules(source: RuleSource): EventRules {
  const banned = source.banned ?? [];
  const policy = source.banPolicy ?? null;
  return {
    banned,
    policy,
    banDebuffs: banPolicyForbidsDebuff(policy),
    bannedKeys: new Set(banned.map(normalizeRuleName)),
    inheritedOnlyKeys: new Set((policy?.inheritedOnly ?? []).map(normalizeRuleName)),
  };
}

/** 본체 고유·진화(계승 아님, 등급 3~6)인지 */
export function isOriginalUniqueOrEvolution(
  skill: Pick<RuleSkill, 'rarity' | 'inherited'>,
): boolean {
  return !skill.inherited && skill.rarity >= 3 && skill.rarity <= 6;
}

/**
 * 대회 금지 여부.
 * 1. 금지 목록 이름과 일치: 정책의 본체 고유·진화 면제, 계승 버전만 금지 규칙을 따른다(현행과 같다).
 * 2. 디버프 금지 정책이면 목록에 없는 디버프 스킬도 금지한다(본체 고유·진화 면제는 같다).
 *    목록의 이름과 한국어 명칭이 다른 상위(금색) 디버프가 '적합'으로 나오던 버그를 막는다.
 */
export function isBanned(skill: RuleSkill, rules: EventRules): boolean {
  const exempt =
    rules.policy?.exemptOriginalUniqueAndEvolution === true && isOriginalUniqueOrEvolution(skill);
  const key = normalizeRuleName(skill.name);
  if (rules.bannedKeys.has(key)) {
    if (exempt) return false;
    if (rules.inheritedOnlyKeys.has(key)) return skill.inherited;
    return true;
  }
  if (rules.banDebuffs && skill.harm === 'debuff') return !exempt;
  return false;
}

/** 효과 종류: 흥분(掛かり) 시간 변화. 타인에게 걸면 양수도 불리하다 */
const EFFECT_TEMPTATION = 13;
/** 효과 종류: 출발 지연 배율(1/10000배). 1배보다 크면 불리하다 */
const EFFECT_START_DELAY_RATE = 10;
/** 효과 종류: 출발 지연 추가. 양수가 불리하다 */
const EFFECT_START_DELAY = 14;

const isSelf = (target: number | null) => target == null || target === 1;

/** 자신에게 걸렸을 때 불리한 효과인지 */
function isBadForSelf({ type, value }: { type: number; value: number }): boolean {
  if (type === EFFECT_START_DELAY_RATE) return value > 10000;
  if (type === EFFECT_START_DELAY) return value > 0;
  return value < 0;
}

/** 스킬 상세의 효과로 해로운 효과를 분류한다. 해당 없으면 null. */
export function classifyHarm(detail: Pick<SkillDetail, 'groups'>): SkillHarm | null {
  const effects = detail.groups.flatMap((g) => g.effects);
  if (effects.length === 0) return null;
  const debuff = effects.some(
    (e) => !isSelf(e.target) && (e.value < 0 || e.type === EFFECT_TEMPTATION),
  );
  if (debuff) return 'debuff';
  return effects.every((e) => isSelf(e.target) && isBadForSelf(e)) ? 'penalty' : null;
}
