/**
 * 정적 판정을 통과한 스킬에 남은 조건(레이스 중에 정해지는 조건)을 짧은 말로 요약한다(SKL-02).
 * 판정(domain/conditions)은 바꾸지 않고, 살아남은 분기의 모르는 항만 읽는다.
 * - 언제·어디서(구간, 코너, 남은 거리)가 있으면 그것만: "종반 발동", "중반 코너 발동"
 * - 없으면 순위나 주변 상황 하나: "상위 50%일 때"
 */
import {
  evaluateCondition,
  parseCondition,
  type ConditionContext,
  type JudgeableSkill,
  type Term,
} from '../conditions/index.ts';
import { conditionKeyLabel, describeCondition, hasConditionLabel } from './describe.ts';

export interface RemainingConditions {
  /** 목록에 쓰는 짧은 말. 분기가 여럿이고 서로 다르면 "외 n"을 붙인다 */
  label: string;
  /** 분기마다 남은 조건 전부(문장) */
  details: string[];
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

const PHASES = ['초반', '중반', '종반', '라스트 스퍼트'];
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

function phaseText(terms: Terms): string | null {
  for (const [key, part] of PHASE_PARTS) {
    const name = PHASES[find(terms, key, '==')?.value ?? -1];
    if (name) return part ? `${name} ${part}` : name;
  }
  const r = range(terms, 'phase');
  if (r) {
    const { min, max } = r;
    if (min !== null && min === max) return PHASES[min] ?? null;
    if (min !== null && max === null) return min === 1 ? '중반 이후' : (PHASES[min] ?? null);
    if (min === null && max !== null) return PHASES[max] ? `${PHASES[max]}까지` : null;
    if (min !== null && max !== null && PHASES[min] && PHASES[max])
      return `${PHASES[min]}~${PHASES[max]}`;
  }
  return isOn(terms, 'is_lastspurt') ? '라스트 스퍼트' : null;
}

/** 한 지점을 뜻하는 좁은 범위(예: 199~201, 50~51)의 대표 값: 5의 배수가 있으면 그 값, 없으면 가운데 */
const pointOf = (min: number, max: number) => {
  const five = Math.floor(max / 5) * 5;
  return five >= min ? five : Math.round((min + max) / 2);
};

/** 진행률·남은 거리로 정한 지점 */
function pointText(terms: Terms): string | null {
  const left = range(terms, 'remain_distance');
  if (left) {
    const { min, max } = left;
    if (min !== null && max !== null)
      return max - min <= 2 ? `남은 ${pointOf(min, max)}m` : `남은 ${max}~${min}m`;
    return max !== null ? `남은 ${max}m 이내` : `남은 ${min}m 전`;
  }
  const after = find(terms, 'distance_rate_after_random', '==');
  if (after) return after.value === 50 ? '후반' : `${after.value}% 이후`;
  const rate = range(terms, 'distance_rate');
  if (rate) {
    const { min, max } = rate;
    if (min !== null && max !== null)
      return max - min <= 2 ? `${pointOf(min, max)}% 지점` : `${min}~${max}% 지점`;
    if (min !== null) return min === 50 ? '후반' : `${min}% 이후`;
    return max === 50 ? '전반' : `${max}% 이전`;
  }
  return null;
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
  if (find(terms, 'corner', '!=', 0) || isOn(terms, 'all_corner_random')) return place('코너');
  return find(terms, 'phase_corner_random') ? place('코너') : null;
}

function whereText(terms: Terms): string | null {
  const place = placeText(terms);
  // 최종 코너·직선은 그 자체로 시점이 정해진다
  if (place?.final) return place.text;
  const time = phaseText(terms) ?? pointText(terms);
  return [time, place?.text].filter(Boolean).join(' ') || null;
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

function branchLabel(terms: Terms): string {
  const where = whereText(terms);
  if (where) return `${where} 발동`;
  const situation = SITUATIONS.find(([test]) => test(terms))?.[1] ?? orderText(terms);
  if (situation) return situation;
  if (terms.length > 0 && terms.every((t) => t.key === 'always')) return '항상 발동';
  const named = terms.find((t) => hasConditionLabel(t.key));
  // "경과 시간(초)" → "경과 시간 조건"
  return named ? `${conditionKeyLabel(named.key).replace(/\(.*\)$/, '')} 조건` : '레이스 중 조건';
}

/** 조건식에서 이 레이스에 살아남은 분기마다 모르는 항만 남긴다 */
function survivingUnknowns(expr: string, ctx: ConditionContext): Term[][] {
  const ast = parseCondition(expr);
  return ast.branches
    .filter((b) => evaluateCondition({ source: ast.source, branches: [b] }, ctx).length > 0)
    .map((b) => b.filter((t) => t.kind === 'raw' || ctx[t.key] == null));
}

const termSource = (t: Term) => (t.kind === 'raw' ? t.text : `${t.key}${t.op}${t.value}`);

/**
 * 스킬에 남은 조건. 살아남은 분기가 없거나(발동 불가) 남은 조건이 하나도 없으면 null.
 * 발동 조건에 남은 것이 없고 사전 조건에만 있으면 사전 조건을 쓴다.
 */
export function remainingConditions(
  skill: Pick<JudgeableSkill, 'conditionGroups'>,
  ctx: ConditionContext,
): RemainingConditions | null {
  const labels = new Set<string>();
  const details = new Set<string>();
  for (const g of skill.conditionGroups) {
    const pre = survivingUnknowns(g.precondition, ctx);
    if (pre.length === 0) continue;
    const own = survivingUnknowns(g.condition, ctx);
    for (const branch of own.some((b) => b.length > 0) ? own : own.length > 0 ? pre : []) {
      if (branch.length === 0) continue;
      labels.add(branchLabel(branch.filter((t): t is Compare => t.kind === 'compare')));
      details.add(describeCondition(branch.map(termSource).join('&')).join(', '));
    }
  }
  if (labels.size === 0) return null;
  // 코너마다 분기를 나눈 스킬(1~4코너)은 "코너 발동" 하나로 모은다
  if (labels.size > 1 && [...labels].every((l) => /^\d코너 발동$/.test(l)))
    return { label: '코너 발동', details: [...details] };
  const [first] = labels;
  return {
    label: labels.size > 1 ? `${first} 외 ${labels.size - 1}` : first!,
    details: [...details],
  };
}
