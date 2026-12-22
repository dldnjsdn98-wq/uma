/**
 * 정적 판정을 통과한 스킬에 남은 조건(레이스 중에 정해지는 조건)을 짧은 말로 요약한다(SKL-02).
 * 판정(domain/conditions)은 바꾸지 않고, 살아남은 분기의 모르는 항만 읽는다.
 * - 언제·어디서(구간, 코너, 남은 거리)가 있으면 그것만: "종반 발동", "중반 코너 발동"
 * - 없으면 순위나 주변 상황 하나: "상위 50%일 때"
 */
import {
  evaluateCondition,
  parseCondition,
  STATIC_CONDITION_KEYS,
  UNJUDGED_RACE_KEYS,
  type ConditionContext,
  type JudgeableSkill,
  type Term,
} from '../conditions/index.ts';
import { conditionKeyLabel, describeTerm, hasConditionLabel, PHASE } from './describe.ts';

export interface RemainingConditions {
  /** 목록에 쓰는 짧은 말. 분기가 여럿이고 서로 다르면 "외 n"을 붙인다 */
  label: string;
  /** 분기마다 남은 조건 전부(문장). 사전 조건은 "사전 조건: "으로 시작한다 */
  details: string[];
  /**
   * - `race`: 대회 조건은 모두 맞고 레이스 중 조건만 남음
   * - `race-unknown`: 대회에서 정하지 않았거나 판정하지 못하는 대회 조건도 남음(예: 날씨 미확인)
   * - `blocked`: 같은 스킬의 다른 분기가 먼저 발동해야 하는데, 그 분기가 이 레이스에 맞지 않음
   */
  basis: 'race' | 'race-unknown' | 'blocked';
}

type Compare = Extract<Term, { kind: 'compare' }>;
type Terms = readonly Compare[];

const find = (terms: Terms, key: string, op?: string, value?: number) =>
  terms.find(
    (t) =>
      t.key === key &&
      (op === undefined || t.op === op) &&
      (value === undefined || t.value === value),
  );
const isOn = (terms: Terms, ...keys: string[]) => keys.some((k) => find(terms, k, '==', 1));

/** 같은 키의 하한·상한. `==`는 둘 다, `>`·`<`는 1만큼 좁힌 값(정수 조건) */
function range(terms: Terms, key: string): { min: number | null; max: number | null } | null {
  let min: number | null = null;
  let max: number | null = null;
  for (const t of terms) {
    if (t.key !== key) continue;
    if (t.op === '>=' || t.op === '==') min = t.value;
    if (t.op === '<=' || t.op === '==') max = t.value;
    if (t.op === '>') min = t.value + 1;
    if (t.op === '<') max = t.value - 1;
  }
  return min === null && max === null ? null : { min, max };
}

/** 구간을 나눠 고르는 조건 → 구간 이름 뒤에 붙는 말 */
const PHASE_PARTS: readonly (readonly [string, string])[] = [
  ['phase_firstquarter_random', '초입'],
  ['phase_firstquarter', '초입'],
  ['phase_firsthalf_random', '전반'],
  ['phase_firsthalf', '전반'],
  ['phase_first_half_straight_random', '전반'],
  ['phase_laterhalf_random', '후반'],
  ['phase_laterhalf', '후반'],
  ['phase_latter_half_straight_random', '후반'],
  ['phase_random', ''],
  ['phase_corner_random', ''],
  ['phase_straight_random', ''],
];

/** 구간. exact는 한 구간으로 정해진 것(이상·이하가 아닌 것) */
function phaseText(terms: Terms): { text: string; exact: boolean } | null {
  for (const [key, part] of PHASE_PARTS) {
    const name = PHASE[find(terms, key, '==')?.value ?? -1];
    if (name) return { text: part ? `${name} ${part}` : name, exact: true };
  }
  const { min = null, max = null } = range(terms, 'phase') ?? {};
  const [from, to] = [PHASE[min ?? -1], PHASE[max ?? -1]];
  if (from && min === max) return { text: from, exact: true };
  if (from && to) return { text: `${from}~${to}`, exact: false };
  if (from) return { text: min === 1 ? '중반 이후' : from, exact: false };
  if (to) return { text: `${to}까지`, exact: false };
  return isOn(terms, 'is_lastspurt') ? { text: '라스트 스퍼트', exact: false } : null;
}

/** 한 지점을 뜻하는 좁은 범위(예: 199~201, 50~51)의 대표 값: 5의 배수가 있으면 그 값, 없으면 가운데 */
const pointOf = (min: number, max: number) => {
  const five = Math.floor(max / 5) * 5;
  return five >= min ? five : Math.round((min + max) / 2);
};
const isPoint = (min: number, max: number) => max - min <= 2;

/** 언제: 양쪽이 막힌 지점 → 한 구간 → 남은 거리 이내 → 열린 구간 → 한쪽만 막힌 지점 순으로 좁은 것을 쓴다 */
function timeText(terms: Terms): string | null {
  const left = range(terms, 'remain_distance');
  const rate = range(terms, 'distance_rate');
  if (left && left.min !== null && left.max !== null) {
    const { min, max } = left;
    return isPoint(min, max) ? `남은 ${pointOf(min, max)}m` : `남은 ${max}~${min}m`;
  }
  if (rate && rate.min !== null && rate.max !== null) {
    const { min, max } = rate;
    return isPoint(min, max) ? `${pointOf(min, max)}% 지점` : `${min}~${max}% 지점`;
  }
  const phase = phaseText(terms);
  if (phase?.exact) return phase.text;
  if (left && left.max !== null) return `남은 ${left.max}m 이내`;
  if (phase) return phase.text;
  const after = find(terms, 'distance_rate_after_random', '==')?.value ?? rate?.min ?? null;
  if (after !== null) return after === 50 ? '후반' : `${after}% 이후`;
  if (rate) return rate.max === 50 ? '전반' : `${rate.max}% 이전`;
  return left ? `남은 ${left.min}m 전` : null;
}

const STRAIGHTS = [
  'straight_random',
  'phase_straight_random',
  'phase_first_half_straight_random',
  'phase_latter_half_straight_random',
];

function placeText(terms: Terms): { text: string; final: boolean } | null {
  const final = (text: string) => ({ text, final: true });
  const place = (text: string) => ({ text, final: false });
  if (isOn(terms, 'is_last_straight', 'is_last_straight_onetime')) return final('최종 직선');
  if (isOn(terms, 'is_finalcorner_laterhalf')) return final('최종 코너 후반');
  if (isOn(terms, 'is_finalcorner_random')) return final('최종 코너');
  const straight = find(terms, 'corner', '==', 0);
  if (isOn(terms, 'is_finalcorner')) {
    if (straight) return final('최종 직선');
    return final(find(terms, 'corner') ? '최종 코너' : '최종 코너 이후');
  }
  if (isOn(terms, 'up_slope_random', 'up_slope_random_later_half')) return place('오르막');
  if (isOn(terms, 'down_slope_random')) return place('내리막');
  const slope = find(terms, 'slope', '==')?.value;
  if (slope === 1) return place('오르막');
  if (slope === 2) return place('내리막');
  const corner = find(terms, 'corner_random', '==') ?? find(terms, 'corner', '==');
  if (corner && corner.value > 0) return place(`${corner.value}코너`);
  if (straight || STRAIGHTS.some((k) => find(terms, k))) return place('직선');
  const onCorner =
    find(terms, 'corner', '!=', 0) ??
    find(terms, 'all_corner_random', '==', 1) ??
    find(terms, 'phase_corner_random');
  return onCorner ? place('코너') : null;
}

function whereText(terms: Terms): string | null {
  const place = placeText(terms);
  // 최종 코너·직선은 그 자체로 시점이 정해진다
  if (place?.final) return place.text;
  return [timeText(terms), place?.text].filter(Boolean).join(' ') || null;
}

function orderText(terms: Terms): string | null {
  const order = range(terms, 'order');
  const rate = range(terms, 'order_rate');
  // 비율이 순위보다 출전 수에 덜 흔들려 먼저 쓴다. 1위 조건은 그대로 1위
  if (order?.max === 1) return '1위일 때';
  if (rate) {
    const { min, max } = rate;
    if (min !== null && max !== null) return `순위 ${min}~${max}%일 때`;
    return max !== null ? `상위 ${max}%일 때` : `하위 ${100 - min!}%일 때`;
  }
  if (!order) return null;
  const { min, max } = order;
  if (min !== null && max !== null) return min === max ? `${min}위일 때` : `${min}~${max}위일 때`;
  if (max !== null) return `${max}위 이내일 때`;
  return min! > 1 ? `${min}위 이하일 때` : null;
}

/** 순위 말고 한 가지로 말할 수 있는 상황 */
const SITUATIONS: readonly (readonly [(t: Terms) => unknown, string])[] = [
  [(t) => (range(t, 'change_order_onetime')?.max ?? 0) < 0, '추월했을 때'],
  [(t) => (range(t, 'change_order_onetime')?.min ?? 0) > 0, '추월당했을 때'],
  [(t) => isOn(t, 'is_overtake'), '추월 중일 때'],
  [(t) => find(t, 'blocked_front') ?? find(t, 'blocked_front_continuetime'), '앞이 막혔을 때'],
  [(t) => find(t, 'blocked_side_continuetime'), '옆이 막혔을 때'],
  [(t) => find(t, 'blocked_all_continuetime'), '앞과 옆이 막혔을 때'],
  [(t) => isOn(t, 'is_activate_heal_skill'), '회복 스킬을 쓸 때'],
  [(t) => isOn(t, 'is_badstart'), '늦게 출발했을 때'],
  [(t) => find(t, 'is_badstart', '==', 0), '늦지 않게 출발했을 때'],
];

/** 대회를 고르면 정해지는 조건. 여기 남아 있으면 대회에서 정하지 않았거나 판정하지 못하는 것이다 */
const RACE_KEYS: ReadonlySet<string> = new Set([...STATIC_CONDITION_KEYS, ...UNJUDGED_RACE_KEYS]);
/** 대부분의 주자가 만족하는 곁가지 조건. 다른 조건이 있으면 이름으로 쓰지 않는다 */
const isGuard = (t: Compare) =>
  t.key === 'accumulatetime' ||
  ((t.key === 'temptation_count' || t.key === 'is_temptation') && t.op === '==' && t.value === 0);
/** "경과 시간(초)" → "경과 시간" */
const shortLabel = (key: string) => conditionKeyLabel(key).replace(/\(.*\)$/, '');

function branchLabel(terms: Terms): string {
  const race = terms.find((t) => RACE_KEYS.has(t.key));
  if (race) return `${shortLabel(race.key)} 미확인`;
  const where = whereText(terms);
  if (where) return `${where} 발동`;
  const situation = SITUATIONS.find(([test]) => test(terms))?.[1] ?? orderText(terms);
  if (situation) return situation;
  if (terms.length > 0 && terms.every((t) => t.key === 'always')) return '항상 발동';
  const main = terms.filter((t) => !isGuard(t));
  const named = (main.length > 0 ? main : terms).find((t) => hasConditionLabel(t.key));
  return named ? `${shortLabel(named.key)} 조건` : '레이스 중 조건';
}

/** 조건식에서 이 레이스에 살아남은 분기마다 모르는 항만 남긴다 */
function survivingUnknowns(expr: string, ctx: ConditionContext): Term[][] {
  const { source, branches } = parseCondition(expr);
  return branches.flatMap((branch) => {
    const [alive] = evaluateCondition({ source, branches: [branch] }, ctx);
    if (!alive) return [];
    const unknown = new Set(alive.unknownKeys);
    return [branch.filter((t) => unknown.has(t.kind === 'raw' ? t.text : t.key))];
  });
}

const comparesOf = (branch: readonly Term[]) =>
  branch.filter((t): t is Compare => t.kind === 'compare');
const hasRaceKey = (branch: readonly Term[]) =>
  comparesOf(branch).some((t) => RACE_KEYS.has(t.key));
const sentence = (branch: readonly Term[]) => branch.map(describeTerm).join(', ');

function joinLabels(labels: readonly string[]): string {
  const unique = [...new Set(labels)];
  if (unique.length === 1) return unique[0]!;
  // 코너마다 분기를 나눈 스킬(1~4코너)은 "코너 발동" 하나로 모은다
  if (unique.every((l) => /^\d코너 발동$/.test(l))) return '코너 발동';
  return `${unique[0]} 외 ${unique.length - 1}`;
}

/**
 * 스킬에 남은 조건. 살아남은 분기가 없거나(발동 불가) 남은 조건이 하나도 없으면 null.
 * 요약은 발동 조건으로 만들고, 발동 조건에 남은 것이 없으면 사전 조건으로 만든다.
 */
export function remainingConditions(
  skill: Pick<JudgeableSkill, 'conditionGroups'>,
  ctx: ConditionContext,
): RemainingConditions | null {
  /** 스스로 발동하는 분기와, 같은 스킬의 다른 분기가 먼저 발동해야 하는 분기 */
  const first: string[] = [];
  const following: string[] = [];
  const details = new Set<string>();
  let raceKnown = false;
  for (const g of skill.conditionGroups) {
    const pre = survivingUnknowns(g.precondition, ctx);
    const own = survivingUnknowns(g.condition, ctx);
    if (pre.length === 0 || own.length === 0) continue;
    const preLeft = pre.filter((b) => b.length > 0);
    const ownLeft = own.filter((b) => b.length > 0);
    for (const b of ownLeft.length > 0 ? ownLeft : preLeft) {
      const terms = comparesOf(b);
      (isOn(terms, 'is_activate_other_skill_detail') ? following : first).push(branchLabel(terms));
    }
    for (const b of preLeft) details.add(`사전 조건: ${sentence(b)}`);
    for (const b of ownLeft) details.add(sentence(b));
    raceKnown ||= !pre.every(hasRaceKey) && !own.every(hasRaceKey);
  }
  if (details.size === 0) return null;
  if (first.length === 0)
    return { label: '먼저 발동할 조건 불일치', details: [...details], basis: 'blocked' };
  return {
    label: joinLabels([...first, ...following]),
    details: [...details],
    basis: raceKnown ? 'race' : 'race-unknown',
  };
}
