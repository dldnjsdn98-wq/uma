/**
 * AI에게 보내는 앞부분의 글: 할 일, 판단 기준, 시나리오 규칙(TRN-17). 시나리오와 목적이 같으면 턴이 바뀌어도 글자까지 같아야 한다
 * (앞부분이 같으면 요금이 싸다). 그래서 이번 턴의 값은 여기에 넣지 않는다.
 *
 * 규칙은 앱의 추천(TRN-13)이 이미 쓰는 것뿐이고 출처는 `training-advice/limits.ts`와 `training-advice/scenarios/`에 있다.
 * 새 규칙은 여기에 먼저 적지 않는다. 숫자는 그쪽의 상수를 쓴다
 */
import {
  BOND_LAST_TURN,
  BOND_MIN,
  DIRT_FAN_MILESTONES,
  FAIL_ENERGY,
  FAN_MILESTONES,
  LAST_CAMP_FAIL,
  LOW_TRAINING_PT,
  OUTING_FROM_TURN,
  SAFE_FAIL,
  SPECIAL_FRIENDS,
} from '../training-advice/index.ts';
import { turnName } from './words.ts';

/** 사용자가 육성 실황에서 모은 원칙(`판단기준.csv`, T21c). 시나리오와 목적에 맞는 것만 넘긴다 */
export interface Criterion {
  /** 시기. 없으면 언제나 */
  when?: string;
  situation: string;
  action: string;
  avoid?: string;
  reason?: string;
}

/** 이유의 길이 상한(공백 포함) */
export const REASON_LIMIT = 40;

const TASK = [
  '너는 게임 우마무스메(한국 서버)의 육성을 돕는다. 이번 턴에 할 행동 하나를 고른다.',
  '사용자의 글에 이번 턴에 읽은 값과 고를 수 있는 행동의 번호가 있다. 그 번호 안에서만 고른다.',
  '적혀 있지 않은 값은 모르는 것이다. 짐작하지 않는다. "모름"인 값을 이유로 쓰지 않는다.',
  '앱의 추천은 참고다. 더 나은 것이 있으면 다르게 골라도 된다.',
];

const ANSWER = [
  'pick: 고른 행동의 번호.',
  'alt: 그다음으로 나은 행동의 번호. 없으면 0.',
  `reason: 고른 이유. 한국어 존댓말 한 문장이고 공백까지 ${REASON_LIMIT}자를 넘지 않는다.`,
  '이유의 숫자는 사용자의 글에 있는 값만 그대로 쓴다. 계산한 값, 확률, 점수, 승률은 쓰지 않는다. 행동의 번호도 쓰지 않는다.',
];

const fans = (list: typeof FAN_MILESTONES) =>
  list.map((m) => `${turnName(m.turn)}까지 ${m.fans / 10_000}만`).join(', ');

const COMMON = [
  '사용자가 출주표에 넣은 레이스는 사용자가 정한 것이라 가장 먼저다.',
  '목표의 팬 수가 모자라면 목표 턴 전에 레이스로 채워야 한다.',
  `체력이 ${FAIL_ENERGY}% 이하이면 훈련이 실패할 수 있다. 실패율 ${SAFE_FAIL}%까지는 우정 훈련처럼 좋은 훈련이면 눌러 볼 만하다.`,
  '의욕이 저조나 최악이면 올리는 것이 먼저다.',
  '우정 훈련은 스탯이 더 많이 오르고, 켜는 서포트가 많을수록 좋다.',
  `${turnName(BOND_LAST_TURN)}까지는 우정 게이지가 덜 찬 서포트가 ${BOND_MIN}명 이상 있는 훈련으로 우정을 쌓는다.`,
  '힌트 표시는 힌트를 줄 수 있다는 뜻이다. 어느 스킬이 나올지는 알 수 없다.',
  '스탯은 상한까지만 오른다. 훈련의 상승량 가운데 상한을 넘는 만큼은 받지 못한다. 상한에 닿은 스탯의 훈련도 우정 훈련, 힌트, 스킬 Pt 때문에 좋을 수 있다.',
  '양호실은 켜져 있을 때만 고를 수 있는 행동에 있고 상태 이상을 고친다. 되도록 빨리 고치는 것이 좋지만 두어도 되는 것도 있다. 어떤 상태 이상인지는 모른다.',
  '레이스를 여러 턴 이어 나가면 의욕이나 스탯이 떨어질 수 있다. 해마다 12월 후반의 레이스는 괜찮다.',
];

const MAIN = [
  '본육성이다. 목표에 모자란 스탯을 채우는 훈련이 스킬 Pt만 많은 훈련보다 먼저다.',
  '목표 스탯은 육성이 끝날 때의 값이다. 지금 모자란 것은 당연하다.',
];
const FACTOR = [
  '인자작이다. 목표 스탯은 보지 않는다. 아직 못 받은 스킬의 힌트를 되도록 많이 받는 것이 목적이다.',
  '훈련끼리는 힌트가 우정 훈련보다 먼저고, 힌트도 우정도 없으면 스킬 Pt가 많은 쪽이다.',
];

/** 7~8월이 보통의 여름 합숙인 시나리오 */
const CAMP = '6월에는 7월의 여름 합숙에 대비해 체력을 채워 둔다. 합숙 중에는 훈련이 강하다.';
const FANS = `고유 스킬의 레벨은 총 팬 수로 오른다: ${fans(FAN_MILESTONES)}. 더트 적성이 높고 잔디 적성이 낮은 육성마는 ${fans(DIRT_FAN_MILESTONES)}이다. 총 팬 수는 읽지 못해 채웠는지 모른다.`;

/** 시나리오 id → 규칙 */
const SCENARIOS: Readonly<Record<string, readonly string[]>> = {
  ura: [
    '육성 목표 밖의 레이스에도 3~4회는 나가 스킬 Pt와 팬을 모은다. 훈련이 약한 턴이 알맞다.',
    CAMP,
    FANS,
  ],
  aoharu: ['육성 목표 밖의 레이스는 1~3회면 충분하다. 훈련이 먼저다.', CAMP, FANS],
  climax: [
    `체력이 ${FAIL_ENERGY}%보다 많고 G3 이상의 레이스가 있으면, 우정 훈련을 켜는 서포트가 2명이 안 될 때는 훈련보다 레이스가 먼저다.`,
    '보통 세 번 나가고 한 번은 쉬거나 훈련한다. 여름 합숙 중에는 훈련이 먼저다.',
    CAMP,
  ],
  'grand-live': [
    '훈련, 특히 우정 훈련이 먼저다. 레이스는 목표와 팬 수에 필요한 만큼만 나간다.',
    CAMP,
    FANS,
  ],
  'grand-masters': ['우정 훈련과 목표 레이스는 조각을 2개 준다.', CAMP, FANS],
  larc: [
    '휴식과 일반 외출은 하지 않는다. 클래식 6월, 시니어 5월 후반~6월 전반의 외출로 체력을 채운다.',
    '클래식과 시니어의 7~8월 원정과 시니어 10월부터는 레이스에 나갈 수 없다.',
  ],
  uaf: [
    '휴식, 외출, 레이스를 한 다음 턴은 종목 레벨이 더 오른다. 이어서 해도 겹치지 않는다.',
    '지능 훈련도 체력을 쓴다.',
    FANS,
  ],
  daihoshoku: [FANS],
  mecha: [FANS],
  legends: ['고유 스킬의 레벨은 팬 수가 아니라 연말의 레이스에서 이겨야 오른다.'],
  mujinto: [
    '발전 Pt는 훈련과 레이스로 얻고 휴식으로는 얻지 못한다. 평가회 전에 건설 계획을 채운다.',
    '평가회는 데뷔하는 턴, 주니어 12월 후반, 클래식 6월·12월 후반, 시니어 6월 후반의 행동 뒤에 열리고 체력 20~30, 모든 스탯, 스킬 Pt를 준다. 육성이 끝날 때도 모든 스탯과 스킬 Pt가 오른다.',
    `섬 특훈은 실패하지 않고 체력을 쓰지 않는다. 우정 훈련이 ${SPECIAL_FRIENDS}명 이상 모였을 때 쓰면 좋다.`,
    `데뷔 전에는 우정을 쌓을 서포트가 ${BOND_MIN}명 이상인 훈련이 우정 훈련보다 먼저다. 본육성이면 주니어 12월 후반까지도 우정 훈련을 켜는 서포트가 1명뿐인 훈련보다 먼저다.`,
    '특훈권은 시니어 6월까지 한 장만 가질 수 있어, 있는데 새로 얻으면 버려진다. 클래식 여름 합숙이 시작되면 사라진다.',
    `클래식 여름 합숙 뒤로 계획을 이미 채웠고 우정 훈련이 ${SPECIAL_FRIENDS}명보다 적으면 특훈권을 다음 계획에 남긴다.`,
    `시니어 여름 합숙 전에도 우정 훈련이 ${SPECIAL_FRIENDS}명보다 적으면 한 장을 남긴다. 클래식 여름 합숙 전에는 남기지 않는다.`,
    `${turnName(OUTING_FROM_TURN)}부터 체력이 낮으면 외출이 남아 있는 한 휴식보다 외출이 낫다. 합숙 중에는 외출이 없다.`,
    `본육성이면 우정 훈련을 켜는 서포트가 1명뿐이고 훈련의 스킬 Pt가 ${LOW_TRAINING_PT}보다 적은 턴은 체력이 ${FAIL_ENERGY}%보다 많을 때 훈련보다 레이스가 먼저다. 우정 훈련도 쌓을 우정도 힌트도 없으면 더 그렇다. 쌓을 서포트가 2명 이상이거나 핵심 힌트가 있는 훈련이 있을 때, 데뷔 전, 합숙 중, 이미 두 번 이어 나간 뒤에는 아니다.`,
    `본육성이면 여름 합숙의 마지막 턴(8월 후반)에 우정 훈련이면 실패율 ${LAST_CAMP_FAIL}%까지 감수할 만하다.`,
    FANS,
  ],
};

const list = (title: string, lines: readonly string[]) =>
  [`# ${title}`, ...lines.map((x) => `- ${x}`)].join('\n');

/** 적힌 칸만 한 줄로 */
const criterion = ({ when, situation, action, avoid, reason }: Criterion) =>
  [
    `${when ? `${when}, ` : ''}${situation}: ${action}`,
    ...(avoid ? [`하지 말 것: ${avoid}`] : []),
    ...(reason ? [`이유: ${reason}`] : []),
  ].join('. ');

/** 앞부분의 글. 같은 값을 넣으면 늘 같은 글이다 */
export function systemText(i: {
  scenarioId: string | null;
  factorRun: boolean;
  criteria?: readonly Criterion[];
}): string {
  const rules = (i.scenarioId && SCENARIOS[i.scenarioId]) || [
    '이 시나리오의 규칙은 확인하지 못했다. 공통 기준으로 고른다.',
  ];
  return [
    list('할 일', TASK),
    list('답', ANSWER),
    list('공통 기준', COMMON),
    list('육성 목적', i.factorRun ? FACTOR : MAIN),
    list('시나리오 규칙', rules),
    ...(i.criteria?.length ? [list('육성 실황에서 모은 원칙', i.criteria.map(criterion))] : []),
  ].join('\n\n');
}
