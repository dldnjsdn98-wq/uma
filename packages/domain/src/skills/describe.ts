/**
 * 스킬 효과·지속시간·조건식을 사람이 읽는 문장으로 바꾼다(SKL-04).
 * 문구 규칙(docs/05 6장): 짧게, 나열은 쉼표.
 */
import type { SkillDetail } from '@uma/schema/data';

type Effect = SkillDetail['groups'][number]['effects'][number];

/** 효과 종류 → [이름, 원본 값 나눗수(null=수치 없음), 단위] */
const EFFECT_TYPES: Record<number, readonly [string, number | null, string]> = {
  1: ['스피드', 10000, ''],
  2: ['스태미나', 10000, ''],
  3: ['파워', 10000, ''],
  4: ['근성', 10000, ''],
  5: ['지능', 10000, ''],
  8: ['시야', 10000, 'm'],
  9: ['지구력 회복', 100, '%'],
  10: ['출발 지연 배율', 10000, '배'],
  13: ['흥분 시간', 10000, '초'],
  14: ['출발 지연', 10000, '초'],
  21: ['현재 속도', 10000, 'm/s'],
  22: ['즉시 속도', 10000, 'm/s'],
  27: ['목표 속도', 10000, 'm/s'],
  28: ['횡이동 속도', 10000, 'm/s'],
  29: ['흥분 확률', 10000, '%p'],
  31: ['가속력', 10000, 'm/s²'],
  32: ['모든 기초 능력', 10000, ''],
  37: ['레어 스킬 조건 무시 발동', 10000, '개'],
  38: ['불리한 효과 무효', null, ''],
  41: ['다른 스킬 발동', null, ''],
  42: ['스킬 지속시간', 10000, '배'],
  501: ['이벤트 Pt 보너스', null, ''],
  502: ['이벤트 기초 능력 보너스', null, ''],
  503: ['이벤트 컨디션 최상 확률', null, ''],
};
/** 부호를 붙이지 않는 배율·개수 효과 */
const UNSIGNED = new Set([10, 37, 42]);

const num = (n: number) => String(Math.round(n * 10000) / 10000);

export interface EffectLine {
  type: number;
  text: string;
  /** 다른 주자에게 거는 효과 */
  others: boolean;
  /** 해석하지 못한 효과 */
  unknown: boolean;
}

export function describeEffect(e: Effect): EffectLine {
  const others = e.target != null && e.target !== 1;
  const def = EFFECT_TYPES[e.type];
  if (!def)
    return { type: e.type, text: `특수 효과 ${e.type}(원본 ${e.value})`, others, unknown: true };
  const [label, scale, unit] = def;
  if (scale === null) return { type: e.type, text: label, others, unknown: false };
  const v = e.value / scale;
  const sign = v >= 0 && !UNSIGNED.has(e.type) ? '+' : '';
  return { type: e.type, text: `${label} ${sign}${num(v)}${unit}`, others, unknown: false };
}

export interface DurationText {
  kind: 'passive' | 'instant' | 'timed' | 'unknown';
  /** 기본 지속(초) */
  base: number | null;
  /** 레이스 거리 보정 지속(초) = 기본 × 거리/1000 */
  scaled: number | null;
  text: string;
}

/** 기본 지속시간(1/10000초, -1=상시) → 문장. distance를 주면 거리 보정 값도 붙인다. */
export function describeDuration(baseTime: number | null, distance?: number): DurationText {
  if (baseTime === -1) return { kind: 'passive', base: null, scaled: null, text: '상시' };
  if (baseTime == null || !Number.isFinite(baseTime))
    return { kind: 'unknown', base: null, scaled: null, text: '미확인' };
  if (baseTime === 0) return { kind: 'instant', base: 0, scaled: 0, text: '즉시' };
  const base = baseTime / 10000;
  const scaled = distance && distance > 0 ? (base * distance) / 1000 : null;
  const text =
    scaled === null ? `${num(base)}초` : `${num(base)}초(${distance}m 기준 ${num(scaled)}초)`;
  return { kind: 'timed', base, scaled, text };
}

const KEY_LABELS: Record<string, string> = {
  accumulatetime: '경과 시간(초)',
  activate_count_all: '스킬 발동 수',
  activate_count_end_after: '종반 이후 스킬 발동 수',
  activate_count_heal: '회복 스킬 발동 수',
  activate_count_later_half: '후반 스킬 발동 수',
  activate_count_middle: '중반 스킬 발동 수',
  activate_count_start: '초반 스킬 발동 수',
  all_corner_random: '무작위 코너 구간',
  always: '항상',
  bashin_diff_behind: '뒤 주자와 마신차',
  bashin_diff_infront: '앞 주자와 마신차',
  blocked_front: '앞 막힘',
  blocked_front_continuetime: '앞 막힘 지속(초)',
  blocked_side_continuetime: '옆 막힘 지속(초)',
  change_order_onetime: '순위 변화',
  change_order_up_end_after: '종반 이후 추월 수',
  change_order_up_finalcorner_after: '최종 코너 이후 추월 수',
  change_order_up_middle: '중반 추월 수',
  corner: '코너 번호(0=직선)',
  corner_count: '코너 수',
  corner_random: '무작위 코너',
  course_distance: '레이스 거리(m)',
  distance_diff_rate: '선두와 거리 비율',
  distance_diff_top: '선두와 거리(m)',
  distance_rate: '진행률(%)',
  distance_rate_after_random: '진행률 이후 무작위(%)',
  distance_type: '거리',
  ground_condition: '마장 상태',
  ground_type: '마장',
  hp_per: '남은 지구력(%)',
  is_basis_distance: '근간 거리',
  is_finalcorner: '최종 코너',
  is_finalcorner_laterhalf: '최종 코너 후반',
  is_last_straight: '최종 직선',
  is_overtake: '추월 중',
  is_surrounded: '포위',
  motivation: '컨디션',
  near_count: '근처 주자 수',
  order: '순위',
  order_rate: '순위 비율(%)',
  phase: '구간',
  phase_firsthalf_random: '구간 전반 무작위',
  phase_laterhalf_random: '구간 후반 무작위',
  phase_random: '구간 무작위',
  popularity: '인기',
  post_number: '게이트 번호',
  remain_distance: '남은 거리(m)',
  rotation: '회전',
  running_style: '각질',
  season: '계절',
  slope: '경사',
  straight_random: '무작위 직선',
  time: '시간대',
  track_id: '경기장',
  weather: '날씨',
};

const PHASE = { 0: '초반', 1: '중반', 2: '종반', 3: '라스트 스퍼트' };
const VALUE_LABELS: Record<string, Record<number, string>> = {
  phase: PHASE,
  phase_random: PHASE,
  phase_firsthalf_random: PHASE,
  phase_laterhalf_random: PHASE,
  distance_type: { 1: '단거리', 2: '마일', 3: '중거리', 4: '장거리' },
  ground_type: { 1: '잔디', 2: '더트' },
  ground_condition: { 1: '양호', 2: '다습', 3: '포화', 4: '불량' },
  rotation: { 1: '우회전', 2: '좌회전', 3: '직선' },
  running_style: { 1: '도주', 2: '선행', 3: '선입', 4: '추입' },
  season: { 1: '봄', 2: '여름', 3: '가을', 4: '겨울', 5: '봄' },
  weather: { 1: '맑음', 2: '흐림', 3: '비', 4: '눈' },
  is_basis_distance: { 0: '아님', 1: '맞음' },
};
const OPS: Record<string, string> = {
  '==': '=',
  '!=': '≠',
  '>=': '≥',
  '<=': '≤',
  '>': '>',
  '<': '<',
};

/** 조건 키의 한국어 이름(모르면 원문 키) */
export function conditionKeyLabel(key: string): string {
  return KEY_LABELS[key] ?? key;
}

/** 조건 값의 한국어 표기(모르면 숫자) */
export function conditionValueLabel(key: string, value: number): string {
  return VALUE_LABELS[key]?.[value] ?? String(value);
}

/**
 * 조건식 → 문장. 분기마다 한 줄(배열 원소)로 돌려준다. 빈 조건은 ['조건 없음'].
 * 예: `distance_type==3&phase>=2` → ['거리 = 중거리, 구간 ≥ 종반']
 */
export function describeCondition(expr: string): string[] {
  const source = (expr ?? '').trim();
  if (!source) return ['조건 없음'];
  return source.split('@').map((branch) =>
    branch
      .split('&')
      .map((raw) => {
        const term = raw.trim();
        const m = /^([a-z0-9_]+)(==|!=|>=|<=|>|<)(-?\d+(?:\.\d+)?)$/.exec(term);
        if (!m) return term;
        const [, key, op, value] = m as unknown as [string, string, string, string];
        if (key === 'always' && value === '1') return '항상';
        return `${conditionKeyLabel(key)} ${OPS[op]} ${conditionValueLabel(key, Number(value))}`;
      })
      .join(', '),
  );
}

export interface SkillGroupText {
  effects: EffectLine[];
  duration: DurationText;
  /** 재발동 간격(거리 보정). 원본에 없으면 null */
  cooldown: DurationText | null;
  precondition: string[] | null;
  condition: string[];
  raw: { precondition: string; condition: string };
}

/** 상세의 분기마다 효과·지속·조건 문장을 만든다. distance를 주면 지속시간 보정 */
export function describeSkillGroups(detail: SkillDetail, distance?: number): SkillGroupText[] {
  return detail.groups.map((g) => ({
    effects: g.effects.map(describeEffect),
    duration: describeDuration(g.baseTime, distance),
    cooldown: g.cooldown != null && g.cooldown > 0 ? describeDuration(g.cooldown, distance) : null,
    precondition: g.precondition ? describeCondition(g.precondition) : null,
    condition: describeCondition(g.condition),
    raw: { precondition: g.precondition, condition: g.condition },
  }));
}
