/**
 * 스킬 효과·지속시간·조건식을 사람이 읽는 문장으로 바꾼다(SKL-04).
 * 문구 규칙(docs/05 6장): 짧게, 나열은 쉼표.
 */
import type { SkillDetail } from '@uma/schema/data';
import { parseCondition, type Term } from '../conditions/index.ts';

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
  activate_count_all_team: '팀 스킬 발동 수',
  activate_count_end_after: '종반 이후 스킬 발동 수',
  activate_count_heal: '회복 스킬 발동 수',
  activate_count_later_half: '후반 스킬 발동 수',
  activate_count_middle: '중반 스킬 발동 수',
  activate_count_param_skill: '녹색 스킬 발동 수',
  activate_count_start: '초반 스킬 발동 수',
  all_corner_random: '무작위 코너 구간',
  always: '항상',
  base_guts: '근성',
  base_power: '파워',
  base_speed: '스피드',
  base_stamina: '스태미나',
  base_wiz: '지능',
  bashin_diff_behind: '뒤 주자와 마신차',
  bashin_diff_infront: '앞 주자와 마신차',
  behind_near_lane_time: '바로 뒤 주자 지속(초)',
  behind_near_lane_time_set1: '바로 뒤 주자 지속(초)',
  blocked_all_continuetime: '앞과 옆 막힘 지속(초)',
  blocked_front: '앞 막힘',
  blocked_front_continuetime: '앞 막힘 지속(초)',
  blocked_side_continuetime: '옆 막힘 지속(초)',
  change_order_onetime: '순위 변화',
  change_order_up_end_after: '종반 이후 추월 수',
  change_order_up_finalcorner_after: '최종 코너 이후 추월 수',
  change_order_up_middle: '중반 추월 수',
  compete_fight_count: '경합 횟수',
  corner: '코너 번호(0=직선)',
  corner_count: '코너 수',
  corner_random: '무작위 코너',
  course_distance: '레이스 거리(m)',
  distance_diff_rate: '선두와 거리 비율',
  distance_diff_top: '선두와 거리(m)',
  distance_diff_top_float: '선두와 거리(m)',
  distance_rate: '진행률(%)',
  distance_rate_after_random: '진행률 이후 무작위(%)',
  distance_type: '거리',
  down_slope_random: '무작위 내리막',
  fan_count: '팬 수',
  furlong: '펄롱 구간(약 200m)',
  grade: '레이스 등급',
  ground_condition: '마장 상태',
  ground_type: '마장',
  hp_per: '남은 지구력(%)',
  infront_near_lane_time: '바로 앞 주자 지속(초)',
  is_abroad: '해외 경주',
  is_activate_any_skill: '다른 스킬 발동 직후',
  is_activate_heal_skill: '회복 스킬 발동 직후',
  is_activate_other_skill_detail: '이 스킬의 다른 분기 발동',
  is_badstart: '늦은 출발',
  is_basis_distance: '근간 거리',
  is_behind_in: '뒤 주자가 안쪽',
  is_dirtgrade: '지방 교류 경주',
  is_exist_chara_id: '특정 캐릭터 출전',
  is_exist_skill_id: '특정 스킬 보유 주자 출전',
  is_finalcorner: '최종 코너',
  is_finalcorner_laterhalf: '최종 코너 후반',
  is_finalcorner_random: '무작위 최종 코너',
  is_hp_empty_onetime: '지구력 소진',
  is_last_straight: '최종 직선',
  is_last_straight_onetime: '최종 직선 진입',
  is_lastspurt: '라스트 스퍼트 중',
  is_move_lane: '레인 이동',
  is_other_character_activate_advantage_skill: '다른 주자의 유리한 스킬 발동',
  is_overtake: '추월 중',
  is_surrounded: '포위',
  is_temptation: '흥분 중',
  is_used_skill_id: '특정 스킬 사용',
  lane_type: '달리는 레인',
  last_straight_random: '무작위 최종 직선',
  lastspurt: '라스트 스퍼트 여력',
  motivation: '컨디션',
  near_count: '근처 주자 수',
  near_infront_count: '바로 앞 주자 수',
  order: '순위',
  order_rate: '순위 비율(%)',
  order_rate_in20_continue: '상위 20% 유지',
  order_rate_in40_continue: '상위 40% 유지',
  order_rate_in50_continue: '상위 50% 유지',
  order_rate_in80_continue: '상위 80% 유지',
  order_rate_out20_continue: '상위 20% 밖 유지',
  order_rate_out40_continue: '상위 40% 밖 유지',
  order_rate_out50_continue: '상위 50% 밖 유지',
  order_rate_out70_continue: '상위 70% 밖 유지',
  overtake_target_no_order_up_time: '추월 대상이 있는 시간(초)',
  overtake_target_time: '추월 대상이 된 시간(초)',
  phase: '구간',
  phase_corner_random: '구간 안 무작위 코너',
  phase_first_half_straight_random: '구간 전반 무작위 직선',
  phase_firsthalf: '구간 전반',
  phase_firsthalf_random: '구간 전반 무작위',
  phase_firstquarter: '구간 초입',
  phase_firstquarter_random: '구간 초입 무작위',
  phase_laterhalf: '구간 후반',
  phase_laterhalf_random: '구간 후반 무작위',
  phase_latter_half_straight_random: '구간 후반 무작위 직선',
  phase_random: '구간 무작위',
  phase_straight_random: '구간 안 무작위 직선',
  popularity: '인기',
  post_number: '게이트 번호',
  random_lot: '발동 확률(%)',
  remain_distance: '남은 거리(m)',
  remain_distance_viewer_id: '플레이어 주자의 남은 거리(m)',
  rotation: '회전',
  run_at_full_speed_random: '무작위 전력 스퍼트',
  running_style: '각질',
  running_style_count_nige_otherself: '다른 도주 수',
  running_style_count_oikomi_otherself: '다른 추입 수',
  running_style_count_same: '같은 각질 수',
  running_style_count_same_rate: '같은 각질 비율(%)',
  running_style_count_sashi_otherself: '다른 선입 수',
  running_style_count_senko_otherself: '다른 선행 수',
  running_style_equal_popularity_one: '1번 인기와 같은 각질',
  running_style_temptation_count_nige: '흥분한 도주 수',
  running_style_temptation_count_oikomi: '흥분한 추입 수',
  running_style_temptation_count_sashi: '흥분한 선입 수',
  running_style_temptation_count_senko: '흥분한 선행 수',
  running_style_temptation_opponent_count_nige: '흥분한 상대 도주 수',
  running_style_temptation_opponent_count_oikomi: '흥분한 상대 추입 수',
  running_style_temptation_opponent_count_sashi: '흥분한 상대 선입 수',
  running_style_temptation_opponent_count_senko: '흥분한 상대 선행 수',
  same_skill_horse_count: '같은 스킬을 가진 주자 수',
  season: '계절',
  slope: '경사',
  straight_front_type: '직선 종류',
  straight_random: '무작위 직선',
  succession_skill_count: '계승 스킬 수',
  temptation_count: '흥분 횟수',
  temptation_count_behind: '뒤쪽 흥분한 주자 수',
  temptation_count_infront: '앞쪽 흥분한 주자 수',
  temptation_opponent_count_behind: '뒤쪽 흥분한 상대 수',
  temptation_opponent_count_infront: '앞쪽 흥분한 상대 수',
  time: '시간대',
  track_id: '경기장',
  up_slope_random: '무작위 오르막',
  up_slope_random_later_half: '후반 무작위 오르막',
  visiblehorse: '시야 안 주자 수',
  weather: '날씨',
};

/** 레이스 구간 번호 → 이름 */
export const PHASE: Record<number, string> = {
  0: '초반',
  1: '중반',
  2: '종반',
  3: '라스트 스퍼트',
};
const VALUE_LABELS: Record<string, Record<number, string>> = {
  phase: PHASE,
  phase_random: PHASE,
  phase_straight_random: PHASE,
  phase_latter_half_straight_random: PHASE,
  phase_laterhalf: PHASE,
  phase_first_half_straight_random: PHASE,
  phase_firstquarter_random: PHASE,
  phase_firstquarter: PHASE,
  phase_firsthalf: PHASE,
  phase_corner_random: PHASE,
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

/**
 * 원본 데이터(GameTora)에도 뜻이 '조사 중'이라 이름을 짓지 않은 키. 뜻이 확인되면 KEY_LABELS로 옮긴다.
 * 새 키가 들어오면 tools/golden/test/condition-labels.test.ts가 알린다.
 */
export const UNCONFIRMED_KEYS: readonly string[] = [
  'is_goodstart',
  'is_popularity_top_character_activate_advantage_skill',
  'is_used_skill_id_with_detail_one',
];
const OTHER_CONDITION = '그 밖의 조건';

/** 조건 키의 한국어 이름(모르면 '그 밖의 조건'. 원문은 상세의 '원문' 줄에 있다) */
export function conditionKeyLabel(key: string): string {
  return KEY_LABELS[key] ?? OTHER_CONDITION;
}

/** 한국어 이름이 있는 조건 키인지 */
export const hasConditionLabel = (key: string): boolean => Object.hasOwn(KEY_LABELS, key);

/** 조건 값의 한국어 표기(모르면 숫자) */
export function conditionValueLabel(key: string, value: number): string {
  // 원본 단위가 이름과 다른 키: 0.1m 단위, 0부터 세는 펄롱
  if (key === 'distance_diff_top_float') return String(value / 10);
  if (key === 'furlong') return `${value + 1}번째`;
  return VALUE_LABELS[key]?.[value] ?? String(value);
}

/** 조건 항 하나 → 문장. 문법에 맞지 않는 항은 원문 그대로, 뜻을 모르는 키는 '그 밖의 조건' */
export function describeTerm(term: Term): string {
  if (term.kind === 'raw') return term.text;
  const { key, op, value } = term;
  // 뜻을 모르면 값도 읽을 수 없다
  if (!hasConditionLabel(key)) return OTHER_CONDITION;
  if (key === 'always' && op === '==' && value === 1) return '항상';
  return `${conditionKeyLabel(key)} ${OPS[op]} ${conditionValueLabel(key, value)}`;
}

/**
 * 조건식 → 문장. 분기마다 한 줄(배열 원소)로 돌려준다. 빈 조건은 ['조건 없음'].
 * 예: `distance_type==3&phase>=2` → ['거리 = 중거리, 구간 ≥ 종반']
 */
export function describeCondition(expr: string): string[] {
  return parseCondition(expr).branches.map((b) => b.map(describeTerm).join(', ') || '조건 없음');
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
