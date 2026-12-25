/**
 * 추천 행동의 기준 값과 출처(TRN-13). 규칙은 숫자를 직접 쓰지 않고 여기 것만 쓴다.
 * 확인하지 못한 값은 넣지 않는다(지시서 T21 결정 기록). 출처는 2026-12-23에 열어 확인했다.
 *
 * - [트레이닝] 인벤 「트레이닝 A to Z」 https://uma.inven.co.kr/dataninfo/guide/?bidx=265601
 * - [휴식] 인벤 「우마무스메 휴식과 외출」 https://uma.inven.co.kr/dataninfo/guide/?bidx=265596
 * - [실패율] 인벤 282510 https://uma.inven.co.kr/dataninfo/guide/?bidx=282510 (2026-12-25 확인)
 * - [개선문] 인벤 「개선문 시나리오 공략」 https://uma.inven.co.kr/dataninfo/guide/?bidx=301688
 * - [일정] 인벤 「URA 주요 스케줄 표」 https://uma.inven.co.kr/dataninfo/guide/?bidx=274906 (2026-12-25 확인)
 * - [원정] GameTora 「Project L'Arc」 https://gametora.com/umamusume/project-larc
 */

/** [트레이닝] "현재 체력이 50 이하가 되면 트레이닝에 실패할 확률이 발생합니다". [휴식]도 50 이하를 휴식할 때로 본다 */
export const FAIL_ENERGY = 50;
/**
 * [실패율] "개인적으로는 실패율 10%까지가 안전선이라 생각하며, 일반적으로는 20%까지는 꽤 눌러볼 법한 수치". 글쓴이가 취향이라고 밝힌
 * 숫자라 ⓘ에 공략을 따른다고 적는다. 같은 글의 "어설픈 훈련하다가는 망할 확률만 올라간다"에 따라, 체력이 낮을 때는 우정 훈련·핵심 힌트·
 * 건설 계획에만 쓴다
 */
export const SAFE_FAIL = 10;

/** [휴식] 휴식은 체력을 30·50·70 가운데 하나만큼 회복한다 */
const REST_MIN_GAIN = 30;
/**
 * [트레이닝] "6월엔 레이스, 트레이닝은 자제하고 휴식 또는 외출로 체력을 회복해". 출처에 체력 숫자는 없다.
 * 가장 적게 회복해도 넘치지 않는 체력부터 권한다(위 회복량에서 계산한 값)
 */
export const CAMP_READY_ENERGY = 100 - REST_MIN_GAIN;

/**
 * 우정 쌓기를 권하는 마지막 턴(클래식 6월 후반). [트레이닝] "클래식 급(2년차) 7월까진 가능한 서포트 카드가 2명 이상 있는
 * 트레이닝을 진행해". 7월부터는 합숙이라 그 앞까지로 본다
 */
export const BOND_LAST_TURN = 36;
/** [트레이닝] 위와 같은 문장의 "2명 이상" */
export const BOND_MIN = 2;
/** [트레이닝] 우정 훈련은 "인연 게이지가 주황색 이상이 된 서포트 카드가 주 스탯과 동일한 트레이닝에 있을 경우" */
export const FRIENDSHIP_BANDS: readonly (string | null)[] = ['orange', 'max'];

/**
 * 친구 카드는 초록이면 더 쌓을 서포트로 세지 않는다. [트레이닝] "동료 서포트 카드 채용 시 인연 게이지가 초록색(61~79)
 * 이상이고 외출 이벤트가 발생한 경우, 1월 전반에 추가 스킬 힌트 이벤트". 자기 유형의 훈련이 없어 우정 훈련도 없다
 */
export const FRIEND_TYPE = 'friend';

/** 턴 범위(양 끝 포함). 한 해 24턴, 한 달 2턴 */
type Turns = readonly [from: number, to: number];
const within = (ranges: readonly Turns[], turn: number) =>
  ranges.some(([a, b]) => turn >= a && turn <= b);

/** [트레이닝] 합숙은 클래식·시니어 7~8월, 준비는 그 앞 6월 */
const CAMP: readonly Turns[] = [
  [37, 40],
  [61, 64],
];
const BEFORE_CAMP: readonly Turns[] = [
  [35, 36],
  [59, 60],
];
export const inCampMonths = (turn: number) => within(CAMP, turn);
export const beforeCamp = (turn: number) => within(BEFORE_CAMP, turn);

/**
 * 7~8월이 보통의 여름 합숙인 시나리오. [원정] 개선문까지 나온 "다른 시나리오"는 모두 그렇다.
 * 개선문은 원정으로 바뀌고, 그 뒤의 시나리오는 확인하지 못해 뺐다
 */
const CAMP_SCENARIOS: ReadonlySet<string> = new Set([
  'ura',
  'aoharu',
  'climax',
  'grand-live',
  'grand-masters',
]);
export const hasSummerCamp = (scenarioId: string | null) =>
  scenarioId != null && CAMP_SCENARIOS.has(scenarioId);

/** [개선문] "휴식이나 일반 외출은 누르지 않는다". 합숙 전 체력은 기믹 카드가 알린다 */
export const avoidsRest = (scenarioId: string | null) => scenarioId === 'larc';

/** 3년(72턴)이 끝나면 파이널즈다. 턴 번호의 뜻(`parseTrainingDate`)이지 고른 기준이 아니다 */
export const LAST_YEAR_TURN = 72;

/**
 * 레이스를 권하는 근거: [일정] "육성 목표 외의 레이스를 최소 3~4회 이상 출주해 스킬 Pt와 팬 수를 확보해".
 * 레이스의 체력 소모, 등급별 보상, 연속 출전의 불이익, 출전 조건은 읽은 글에 없어 쓰지 않는다
 */
/** 맞는 적성은 A 이상(카드의 기본값). 출처의 기준이 아니라 우리가 고른 선이고 ⓘ에 적는다 */
export const RACE_APTITUDE = 7;
