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
 *
 * 시나리오마다 다른 규칙의 출처는 `scenarios/`의 파일마다 있다
 */
import type { Race } from '@uma/schema/data';
import type { FanMilestone, Turns } from './types.ts';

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

export const within = (ranges: readonly Turns[], turn: number) =>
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
 * 무인도: 우정 훈련이 이만큼 모이면 섬 특훈을 쓴다. 게임위드 499493(일본 서버) "基本的には友情トレが2~3人以上発動しているタイミングを
 * 狙おう"
 */
export const SPECIAL_FRIENDS = 2;
/**
 * 특훈권을 한 장만 가질 수 있는 마지막 턴(시니어 6월 후반의 마지막 평가회). 같은 글 "島トレ券は終盤の最終評価会後を除いて1枚まで
 * しか所持できない"
 */
export const ONE_TICKET_LAST_TURN = 60;

/** 3년(72턴)이 끝나면 파이널즈다. 턴 번호의 뜻(`parseTrainingDate`)이지 고른 기준이 아니다 */
export const LAST_YEAR_TURN = 72;

/**
 * 레이스를 권하는 근거: [일정] "육성 목표 외의 레이스를 최소 3~4회 이상 출주해 스킬 Pt와 팬 수를 확보해".
 *
 * [연속] 게임위드 270075 https://gamewith.jp/uma-musume/article/show/270075 (일본 서버) "3回以上連続で出走すると、やる気ダウンや
 * ステータスダウン、バッドステータスの「肌荒れ」となるイベントが確率で発生", "3レース目以降が目標レースだった場合はデメリットが発生しない".
 * 인벤 285710 https://uma.inven.co.kr/dataninfo/guide/?bidx=285710 (한국 서버, 클라이맥스) "3대회 출주 - 휴식의 사이클을 지키는
 * 것이 좋습니다", "매년 12월 후반의 마지막 대회는 출주하더라도 아무런 페널티 이벤트가 발생하지 않기 때문에" (모두 2026-12-25 확인).
 * 앞 턴이 레이스였는지는 기록으로 확실히 알 수 없어(`inferAction`은 데뷔전만 안다) 추천의 조건으로 쓰지 않고 ⓘ에만 적는다
 *
 * 출전에 필요한 팬 수는 레이스마다 있지만(게임위드 259086, 사츠키상 4,500명) 지금 총 팬 수를 읽지 못해 쓰지 않는다
 */
/** 연속 출전의 불이익이 없는 턴: 해마다 12월 후반 */
export const streakSafe = (turn: number) => turn % 24 === 0;

/**
 * 이겼을 때의 이벤트 「レース勝利！(1着)」. 게임위드 540756 https://gamewith.jp/uma-musume/article/show/540756 (일본 서버,
 * 2026-12-25 확인): 체력 -15, 스킬 Pt는 G1 45, G2·G3 35, OP 30. 인벤 285693도 URA·아오하루에서 "기본 체력 소모 15"라고 한다.
 * 레이스 자체의 보상과 레이스 보너스는 들어 있지 않다. Pre-OP는 글에 없다
 */
export const RACE_COST = 15;
export const WIN_SKILL_PT: Partial<Record<Race['grade'], number>> = {
  G1: 45,
  G2: 35,
  G3: 35,
  OP: 30,
};
/** 맞는 적성은 A 이상(카드의 기본값). 출처의 기준이 아니라 우리가 고른 선이고 ⓘ에 적는다 */
export const RACE_APTITUDE = 7;

/**
 * 고유 스킬 레벨이 오르는 총 팬 수(시니어 2월 전반, 4월 전반, 12월 후반). GameTora의 URA Finals, Aoharu Hai, Grand Live,
 * Grand Masters, U.A.F., Great Food Festival, Run! Mecha Umamusume, Design Your Island 글이 모두 같다
 * (https://gametora.com/umamusume/ 아래 ura-finals 등, 2026-12-25 확인). 인벤 279969도 아오하루에서 "6, 7, 12만"이라고 한다
 */
export const FAN_MILESTONES: readonly FanMilestone[] = [
  { turn: 51, fans: 60_000 },
  { turn: 55, fans: 70_000 },
  { turn: 72, fans: 120_000 },
];
/** 같은 글: 더트 적성이 높고 잔디 적성이 낮으면(하루 우라라, 스마트 팔콘) 40,000·60,000·80,000 */
export const DIRT_FAN_MILESTONES: readonly FanMilestone[] = [
  { turn: 51, fans: 40_000 },
  { turn: 55, fans: 60_000 },
  { turn: 72, fans: 80_000 },
];
/** '낮은 잔디 적성'의 숫자는 출처에 없다. 보기로 든 스마트 팔콘의 잔디 적성(E)까지로 본다 */
export const LOW_TURF = 3;
/** 팬 수 기준을 말하기 시작하는 턴(클래식 7월 전반). 출처의 기준이 아니라 우리가 고른 때다 */
export const FANS_FROM_TURN = 37;
