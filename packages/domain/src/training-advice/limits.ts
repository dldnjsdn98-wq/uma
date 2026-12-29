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
import type { FanMilestone, Turns } from './types.ts';

/** [트레이닝] "현재 체력이 50 이하가 되면 트레이닝에 실패할 확률이 발생합니다". [휴식]도 50 이하를 휴식할 때로 본다 */
export const FAIL_ENERGY = 50;
/**
 * [실패율] "개인적으로는 실패율 10%까지가 안전선이라 생각하며, 일반적으로는 20%까지는 꽤 눌러볼 법한 수치". 글쓴이가 취향이라고 밝힌
 * 숫자라 ⓘ에 공략을 따른다고 적는다. 같은 글의 "어설픈 훈련하다가는 망할 확률만 올라간다"에 따라, 체력이 낮을 때는 우정 훈련·핵심 힌트·
 * 건설 계획에만 쓴다
 */
export const SAFE_FAIL = 10;

/**
 * [실황] 무인도 본육성의 여름 합숙 마지막 턴(8월 후반)에는 우정 훈련의 실패율 11~17%를 모두 감수했다(6번, 4명. 상승 합 113~260). 합숙의 다른
 * 턴에는 우정 훈련의 11~17%를 감수하지 않았다(2번). 합숙 밖에서는 우정 2명이어도 14번 가운데 4번, 1명이면 79번 가운데 5번이라 넓히지 않는다
 */
export const LAST_CAMP_FAIL = 17;
/** 여름 합숙의 마지막 턴 */
export const LAST_CAMP_TURNS: readonly number[] = [40, 64];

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
/**
 * 덱의 서포트 수. 한 턴에 저마다 훈련 하나에만 나온다: [실황] 47편에서 한 턴의 우정과 쌓을 서포트를 모두 더해 6명을 넘은 적이 없다
 */
export const DECK_SIZE = 6;
/** [실황] 무인도에서 훈련 하나로 오른 건설 Pt의 가장 큰 값(47편의 훈련 6,195번). 이보다 많이 남았으면 한 번에 채울 수 없다 */
export const BUILD_MAX = 121;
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
 * 무인도의 섬 특훈. 한국 서버 공략 영상(나기)을 T22가 AI로 읽은 내용이다(2026-12-25. 구간을 다시 물어 같은 답이
 * 나왔거나 영상 둘 이상이 같은 것만 쓴다. 사람이 영상을 보고 확인한 것은 아니다)
 * - [무인도 G] https://www.youtube.com/watch?v=BxZTbWN2iM0  - [무인도 H] https://www.youtube.com/watch?v=N7NIjn1gxjs
 * - [무인도 P] https://www.youtube.com/watch?v=L7zlNFfm8aY
 * - [무인도 Q] https://www.youtube.com/watch?v=pYZWW6UG0Uo (꿈틀, 일본 서버)
 *
 * - [실황] 육성 실황 47편(15명), 2026-12-26. 무인도 본육성을 턴별로 적은 `tools/live-runs/data`에서 떼어 둔 육성을 뺀 것이다. 영상 주소와
 *   시각은 그 파일마다 있다. 비율은 그 상황에서 고른 행동이고 정답률이 아니다
 *
 * 2026-12-25 보탬: 사용자가 영상을 AI 둘로 따로 읽어 같은 답이 나온 것을 총괄이 전했다(합숙 때 사라짐, 계획을 채운 뒤 남기기, 책·사진집)
 */
/**
 * [G 14:06] 우정 훈련이 뜨기 시작하면 3명 이상일 때 쓴다(영상의 추천). [실황] 시기와 관계없이 3명이면 대부분, 4명 이상이면 모두 썼다.
 * 계획을 이미 채운 뒤에도 같아서(3명 48턴 가운데 39턴, 4명 이상 모두) 다음 계획에 남기는 선을 따로 두지 않는다. [H 2:22·6:26, P 17:37]은
 * 5명 같은 좋은 자리가 아니면 남기라고 했다
 */
export const SPECIAL_FRIENDS = 3;
/**
 * [실황] '다음 특훈권이 곧 나옴'만으로는 우정이 적은 섬 특훈을 앞세우지 않는다. 쓴 비율: 데뷔 전 0명 55%, 주니어 0명 16%·1명 45%·2명 69%, 클래식
 * 합숙 전 1명 18%·2명 46%, 그 뒤 시니어 6월까지 1명 17%·2명 38%. 3명부터는 어느 때나 86% 이상이다. 절반을 넘으면 앞에 두고, 그보다
 * 한 명 적으면(45~46%) 추천할 다른 것이 없을 때만 추천한다. 안 쓴 까닭으로 우정이 적다,
 * 다음 자리를 기다린다, 레이스가 낫다를 말했다
 */
export const EXPIRING_FRIENDS_JUNIOR = 2; // 클래식부터는 SPECIAL_FRIENDS
/** 주니어의 마지막 턴 */
export const JUNIOR_LAST_TURN = 24;
/** [G 10:37, H 1:15, P 10:22] 시니어 합숙 전까지는 한 장만 가질 수 있고 더 얻으면 사라진다. 한 장 남겨 합숙에 간다 [G 14:49, H 1:47]. 마지막 평가회(시니어 6월 후반) 뒤에는 건설이 없다 [G 14:49] */
export const ONE_TICKET_LAST_TURN = 60;
/**
 * [실황] 목표 레이스로 오르는 건설 Pt의 가장 작은 값. 47편에서 데뷔전을 뺀 목표 레이스 279번이 모두 61~63이고(2착도 62), 다른 레이스는 21~23이다.
 * 실기기에서도 두 번 62였다. 레이스 전날에는 화면에 보이지 않아, 버려진다고 말할 때는 가장 작은 값으로 센다
 */
export const GOAL_RACE_PT = 61;
/**
 * [실황] 다음 턴의 목표 레이스로 이번에 무엇을 하든 특훈권이 버려질 턴에 섬 특훈을 한 것: 우정 0명 2번 가운데 1번, 1명 4번 모두(4명), 2명 8번 모두(7명).
 * 훈련을 해야 버려지는 턴은 1명 5번 가운데 0번, 2명 6번 가운데 4번이라 다른 때('곧 나옴')와 같은 선을 쓴다
 */
export const DOOMED_FRIENDS = 1;
/** [H 8:27, P 13:40·15:01] 클래식 합숙이 시작되면 특훈권이 사라지고, 합숙 중에는 쓰지도 얻지도 못한다. 시니어 합숙 때는 남는다 [P 26:03]. 합숙 직전의 마지막 턴 */
export const LAST_TURN_BEFORE_CAMP = 36;
/**
 * [H 1:02] 바다의 집을 짓기 전에는 특훈권을 아끼지 않는다. [H 5:30] 지은 뒤에는 게이지를 덜 채우며 좋은 자리를 기다릴 수 있다.
 * 바다의 집은 보통 두 번째 계획에서 짓는다. 지었는지는 화면으로 모르므로, 두 번째 평가회(24턴) 뒤에만 기다리기를 대안으로 낸다
 */
export const SAVE_FROM_TURN = 25;
/**
 * [실황] 클래식 1월부터(합숙 빼고) 체력이 50 이하일 때 휴식·외출 116턴 가운데 외출이 93턴이다(데뷔 전 0/32, 주니어 16/35). 까닭으로 외출을 다 못
 * 쓰고 끝난다, 섬 특훈의 우정이 모일 턴을 번다를 말했다. 남은 횟수는 화면에서 읽지 못한다
 */
export const OUTING_FROM_TURN = 25;
/**
 * [실황] 눌러 본 훈련의 스킬 Pt가 모두 이보다 적으면 레이스가 낫다고 본다. 체력 51 이상, 데뷔 뒤, 합숙과 우정 3명 이상인 섬 특훈을 뺀 턴의 레이스
 * 비율: 우정이 많아야 1명이면 Pt 20 미만 31%, 20대 34%, 30대 13%, 40 이상 4%. 우정이 없으면 20 미만 40%, 20대 37%, 30대 17%, 40 이상 0%.
 * 까닭으로 훈련이 별로다, Pt가 20쯤이면 OP 레이스가 낫다를 말했다
 */
export const LOW_TRAINING_PT = 30;
/**
 * [Q 7:50] 터커 외출 뒤 책을 고르면 오르는 건설 Pt. 육성 기록 58편에서 한국 서버는 56번 모두 80, 일본 서버는 52번 가운데 51번 80이고 1번은 값이
 * 적혀 있지 않다. 사진집은 오르지 않는다. 특훈권을 든 채 선을 넘으면 사진집 [G 8:02, P 10:24, H 6:02]
 */
export const BOOK_PT = 80;

/**
 * [실황] 평가회의 체력 회복이 뒤에 오는 턴에 체력이 50 이하일 때(58편): 주니어 12월 후반은 16번 가운데 레이스 13번, 시니어 6월 후반은 4번
 * 가운데 3번이다. 클래식 12월 후반은 7번이라 갈린다(훈련 3, 레이스 2, 외출 2). 클래식 6월 후반만 레이스가 없고 6번 가운데 4번이 휴식·외출이라,
 * 그 턴에는 회복이 와도 쉬기를 뒤로 두지 않는다
 */
export const RECOVER_REST_TURN = LAST_TURN_BEFORE_CAMP;
/** [실황] 1200을 넘은 스탯은 이벤트의 상승이 절반이다: 평가회의 35가 1200 넘은 칸에서는 17(68칸 가운데 대부분), 아래에서는 35(87칸) */
export const HALF_FROM = 1200;
/** 육성 끝의 이벤트. 어느 턴보다 뒤다 */
export const END_TURN = 99;

/** 3년(72턴)이 끝나면 파이널즈다. 턴 번호의 뜻(`parseTrainingDate`)이지 고른 기준이 아니다 */
export const LAST_YEAR_TURN = 72;

/**
 * 레이스를 권하는 근거: [일정] "육성 목표 외의 레이스를 최소 3~4회 이상 출주해 스킬 Pt와 팬 수를 확보해".
 *
 * [연속] 인벤 285710 https://uma.inven.co.kr/dataninfo/guide/?bidx=285710 (클라이맥스, 2026-12-25 확인) "기본적으로는 3대회 출주 -
 * 휴식의 사이클을 지키는 것이 좋습니다", "매년 12월 후반의 마지막 대회는 출주하더라도 아무런 페널티 이벤트(컨디션이나, 스탯 등)가
 * 발생하지 않기 때문에", "피부 트러블까지 걸리면서 3연속 4연속". 몇 번째부터인지는 적혀 있지 않다. 앞에서 몇 번 이어 나갔는지는
 * 기록에서 확실한 것만 알고(`racesInRow`), 알 때만 조건으로 쓴다(`MAX_STREAK`)
 *
 * 등급별 보상은 읽은 글에 없어 쓰지 않는다. 출전에 필요한 팬 수는 `races.json`의 값(GameTora 육성 일정, T25)이다
 */
/** 연속 출전의 불이익이 없는 턴: 해마다 12월 후반 */
export const streakSafe = (turn: number) => turn % 24 === 0;
/**
 * 이만큼 이었으면 목표도 출주표도 아닌 레이스는 추천하지 않고 대안으로만 둔다. [실황] 58편에서 쉬지 않고 이은 레이스는 두 번이 191회, 세 번이
 * 38회, 네 번이 5회다. 앱이 두 번 이상이라고 안 97턴에서 다시 나간 것은 16번이다(7명). 세 번 나가고 쉬는 글([연속])이 다루는 클라이맥스만 `ScenarioStyle.maxStreak`로 다르다
 */
export const MAX_STREAK = 2;
/** 계승이 있는 턴(클래식·시니어 4월 전반, 기능명세 TRN-16의 공식 공지). 이때 적성이 오를 수 있다 */
export const INHERIT_TURNS: readonly number[] = [31, 55];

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
