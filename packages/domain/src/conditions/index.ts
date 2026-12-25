/**
 * 스킬 발동 조건식 파서와 정적 판정(DOM-06).
 *
 * 조건식 문법(게임 원본): `@`로 나눈 분기(OR), 분기 안은 `&`로 나눈 항(AND),
 * 항은 `키 연산자 숫자`(예: `distance_type==3&phase>=2@corner==1`).
 * 대회로 정해지는 키(마장·거리·경기장·회전·계절·날씨·상태·각질)만 판정하고,
 * 레이스 중에 정해지는 동적 조건과 값을 모르는 키는 통과로 본다.
 */
import { isBanned, type EventRules, type SkillHarm } from '../event-rules/index.ts';
import {
  conditionStyle,
  distanceTypeId,
  isBasisDistance,
  type Pace,
  type RaceContext,
} from '../race/index.ts';

export type Operator = '==' | '!=' | '>=' | '<=' | '>' | '<';

export type Term =
  | { kind: 'compare'; key: string; op: Operator; value: number }
  /** 문법에 맞지 않는 항(원문 보존). 판정에서는 모르는 조건으로 통과 */
  | { kind: 'raw'; text: string };

/** OR(분기) of AND(항). 빈 조건식은 항이 없는 분기 하나 = 항상 참 */
export interface ConditionAst {
  source: string;
  branches: readonly (readonly Term[])[];
}

/** 키에는 숫자가 들어갈 수 있다(예: order_rate_in50_continue) */
const TERM = /^([a-z0-9_]+)\s*(==|!=|>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$/;
const cache = new Map<string, ConditionAst>();

/** 조건식을 구문 트리로 바꾼다. 같은 문자열은 캐시한 결과를 돌려준다. */
export function parseCondition(expr: string): ConditionAst {
  const source = (expr ?? '').trim();
  const hit = cache.get(source);
  if (hit) return hit;
  const branches = source
    ? source.split('@').map((branch) =>
        branch.split('&').map((raw): Term => {
          const text = raw.trim();
          const m = TERM.exec(text);
          return m
            ? { kind: 'compare', key: m[1]!, op: m[2] as Operator, value: Number(m[3]) }
            : { kind: 'raw', text };
        }),
      )
    : [[]];
  const ast: ConditionAst = { source, branches };
  cache.set(source, ast);
  return ast;
}

/** 대회·각질로 정해지는 조건 키 */
export const STATIC_CONDITION_KEYS = [
  'ground_type',
  'distance_type',
  'course_distance',
  'track_id',
  'rotation',
  'season',
  'weather',
  'ground_condition',
  'running_style',
  'is_basis_distance',
] as const;
/**
 * 판정하지 않지만 대회를 고르면 정해지는 조건 키. 레이스 중 조건과 구분해 알리는 데 쓴다.
 * 게이트·인기·컨디션처럼 출전할 때마다 달라지는 것은 넣지 않는다.
 */
export const UNJUDGED_RACE_KEYS = [
  'corner_count',
  'grade',
  'is_abroad',
  'is_dirtgrade',
  'time',
] as const;
export type StaticConditionKey = (typeof STATIC_CONDITION_KEYS)[number];

/** 판정 컨텍스트: 키 → 값. 값이 null이거나 키가 없으면 모르는 조건(통과) */
export type ConditionContext = Readonly<Record<string, number | null>>;

/**
 * 레이스와 각질로 조건 컨텍스트를 만든다.
 * 근간 거리 키는 원본 데이터의 `is_basis_distance`다(현행 `basis_distance` 오타 수정).
 */
export function conditionContext(race: RaceContext, pace: Pace): ConditionContext {
  return {
    ground_type: race.ground,
    distance_type: distanceTypeId(race.distance),
    course_distance: race.distance,
    track_id: race.trackId,
    rotation: race.turn,
    season: race.season,
    weather: race.weather,
    ground_condition: race.condition,
    running_style: conditionStyle(pace),
    is_basis_distance: isBasisDistance(race.distance) ? 1 : 0,
  };
}

export interface BranchResult {
  /** 정적으로 일치한 항 수 */
  matched: number;
  /** 판정하지 못한 키(동적 조건·값 미확인·문법 밖) */
  unknownKeys: readonly string[];
}

function compare(a: number, op: Operator, b: number): boolean {
  switch (op) {
    case '==':
      return a === b;
    case '!=':
      return a !== b;
    case '>=':
      return a >= b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    case '<':
      return a < b;
  }
}

/** 조건식을 평가해 살아남은 분기 목록을 돌려준다(빈 배열 = 이 레이스에서 발동 불가). */
export function evaluateCondition(ast: ConditionAst, ctx: ConditionContext): BranchResult[] {
  const out: BranchResult[] = [];
  for (const branch of ast.branches) {
    let ok = true;
    let matched = 0;
    const unknownKeys: string[] = [];
    for (const term of branch) {
      if (term.kind === 'raw') {
        unknownKeys.push(term.text);
        continue;
      }
      const actual = ctx[term.key];
      if (actual == null) {
        unknownKeys.push(term.key);
        continue;
      }
      if (compare(actual, term.op, term.value)) matched++;
      else {
        ok = false;
        break;
      }
    }
    if (ok) out.push({ matched, unknownKeys });
  }
  return out;
}

/** 판정에 필요한 스킬 값(SkillIndexItem과 buildSkillIndex 결과가 이 모양을 따른다) */
export interface JudgeableSkill {
  id: string;
  name: string;
  rarity: number;
  inherited: boolean;
  conditionGroups: readonly { precondition: string; condition: string }[];
  /** 해로운 효과 분류(buildSkillIndex가 채운다). 없으면 분류하지 않음 */
  harm?: SkillHarm | null;
}

/**
 * - `ok`: 정적 조건이 모두 확인되어 일치
 * - `dynamic`: 정적 조건은 통과, 레이스 중 조건이나 값을 모르는 조건이 남음(확인 필요)
 * - `ng`: 이 레이스·각질에서 발동하지 않음(먼저 발동해야 할 분기가 맞지 않는 것 포함), 또는 자기 페널티 스킬
 * - `banned`: 대회 금지
 */
export type Verdict = 'ok' | 'dynamic' | 'ng' | 'banned';
export type JudgeReason =
  'banned' | 'penalty' | 'mismatch' | 'static-match' | 'dynamic' | 'no-data';

export interface SkillJudgement {
  verdict: Verdict;
  reason: JudgeReason;
  /** 가장 많이 일치한 분기의 정적 일치 항 수 */
  matches: number;
  /** 판정하지 못한 키(살아남은 분기 합집합, 중복 없음) */
  unknownKeys: readonly string[];
}

const BANNED: SkillJudgement = { verdict: 'banned', reason: 'banned', matches: 0, unknownKeys: [] };
const MISMATCH: SkillJudgement = {
  verdict: 'ng',
  reason: 'mismatch',
  matches: 0,
  unknownKeys: [],
};
const NO_DATA: SkillJudgement = {
  verdict: 'dynamic',
  reason: 'no-data',
  matches: 0,
  unknownKeys: [],
};

/** 같은 스킬의 다른 분기가 먼저 발동해야 하는 조건 키(데이터에는 `==1`만 있다) */
const FOLLOWS_KEY = 'is_activate_other_skill_detail';
const followsOther = (g: { precondition: string; condition: string }) =>
  g.precondition.includes(FOLLOWS_KEY) || g.condition.includes(FOLLOWS_KEY);

/** 컨텍스트를 직접 받아 판정한다(테스트·고급 용도). 보통은 judgeSkill을 쓴다. */
export function judgeWithContext(
  skill: JudgeableSkill,
  ctx: ConditionContext,
  rules: EventRules,
): SkillJudgement {
  if (isBanned(skill, rules)) return BANNED;
  if (skill.conditionGroups.length === 0) return NO_DATA;
  const branches: BranchResult[] = [];
  for (const g of skill.conditionGroups) {
    const pre = evaluateCondition(parseCondition(g.precondition), ctx);
    if (pre.length === 0) continue;
    const cond = evaluateCondition(parseCondition(g.condition), ctx);
    for (const a of pre)
      for (const b of cond)
        branches.push({
          matched: a.matched + b.matched,
          unknownKeys: [...a.unknownKeys, ...b.unknownKeys],
        });
  }
  if (branches.length === 0) return MISMATCH;
  // 먼저 발동할 분기가 모두 이 레이스에 맞지 않으면 뒤따르는 분기도 발동할 수 없다(D44).
  // 먼저 발동할 분기에 모르는 조건만 있으면 살아 있는 것으로 본다. 데이터에 그런 분기가 없으면 판단하지 않는다
  if (
    branches.every((b) => b.unknownKeys.includes(FOLLOWS_KEY)) &&
    !skill.conditionGroups.every(followsOther)
  )
    return MISMATCH;
  const matches = Math.max(...branches.map((b) => b.matched));
  const unknownKeys = [...new Set(branches.flatMap((b) => b.unknownKeys))];
  if (skill.harm === 'penalty') return { verdict: 'ng', reason: 'penalty', matches, unknownKeys };
  const known = branches.some((b) => b.unknownKeys.length === 0);
  return known
    ? { verdict: 'ok', reason: 'static-match', matches, unknownKeys }
    : { verdict: 'dynamic', reason: 'dynamic', matches, unknownKeys };
}

/** 스킬을 레이스·각질로 정적 판정한다(금지 → 조건 → 페널티 순). */
export function judgeSkill(skill: JudgeableSkill, race: RaceContext, pace: Pace): SkillJudgement {
  return judgeWithContext(skill, conditionContext(race, pace), race.rules);
}

/** 적합(발동 가능)한 판정인지: ok·dynamic */
export function isSuitable(j: SkillJudgement): boolean {
  return j.verdict === 'ok' || j.verdict === 'dynamic';
}
