import type { IslandSpecial, TrainingIsland, TrainingPartner } from '@uma/schema/capture';
import type { GimmickAction, Race, SupportSkillBonus } from '@uma/schema/data';
import type { SkillGrade } from '@uma/schema/goal';
import type { BudgetSkills } from '../budget/index.ts';
import type { DistanceType } from '../race/index.ts';
import {
  STAT_KEYS,
  type EventIndex,
  type MissingHint,
  type Mood,
  type SkillDictionary,
  type StatName,
  type TrainingState,
  type TurnSnapshot,
} from '../training/index.ts';
import type { SkillBonusAdvice, SkillBonusInput } from './skill-bonus.ts';

export { STAT_KEYS };

export type AdviceTurn = Pick<
  TurnSnapshot,
  | 'turn'
  | 'turnsLeft'
  | 'stats'
  | 'skillPt'
  | 'mood'
  | 'energy'
  | 'goal'
  | 'islandMain'
  | 'statCaps'
  | 'infirmary'
>;

/** 훈련 메뉴에서 읽은 값 하나(인식 사건 `training-menu`의 값). 선택 칸은 없으면 '모름' */
export interface TrainingMenuRead {
  selected: StatName;
  /** `STAT_KEYS` 순. 표시가 없으면 0, 못 읽었으면 null */
  gains: readonly (number | null)[];
  skillPt: number | null;
  /** % */
  failRate: number | null;
  partners?: readonly TrainingPartner[];
  /** 훈련 단추 다섯의 `!`(`STAT_KEYS` 순). 가려졌으면 null */
  hintButtons?: readonly (boolean | null)[];
  /** 훈련 단추 다섯의 무지개 테두리(우정 훈련). 가려졌으면 null */
  friendshipButtons?: readonly (boolean | null)[];
  island?: TrainingIsland;
  /** [섬 특훈] 단추 */
  islandSpecial?: IslandSpecial;
}

export interface AdviceSupport {
  /** 카드 유형(훈련 또는 friend·group) */
  type: string;
  hintSkills: readonly string[];
}

/** 카드의 기본 적성(1 = G … 7 = A, 8 = S) */
export interface Aptitudes {
  turf: number;
  dirt: number;
  short: number;
  mile: number;
  middle: number;
  long: number;
}

/** [섬 특훈]을 골랐을 때의 상승량(인식 사건 `training-special`의 값). 실패율은 화면에 없다 */
export interface SpecialGains {
  /** `STAT_KEYS` 순. 못 읽은 칸은 null */
  gains: readonly (number | null)[];
  skillPt: number | null;
  /** 오르는 발전 Pt. 못 읽었으면 null이나 없음 */
  buildPt?: number | null;
}

export interface AdviceInput {
  state: TrainingState;
  /** 지금 화면에서 읽은 값. 못 읽었거나 오래됐으면 null을 넘긴다(그 값을 쓰는 규칙이 모두 쉰다) */
  turn: AdviceTurn | null;
  /** 시나리오 id. 모르면 null */
  scenarioId: string | null;
  /** 키우는 카드(`state.deck.trainee`) */
  trainee: string | null;
  /** 목표의 주자 */
  runnerCardId: string | null;
  /** 공략의 목표 스탯(끝날 때의 값). 없으면 null */
  targetStats: Readonly<Record<StatName, number | null>> | null;
  gradeOf: (skillId: string) => SkillGrade | null;
  skills: SkillDictionary | null;
  tiers: BudgetSkills | null;
  events: EventIndex | null;
  /** 이번 턴에 눌러 본 훈련(3단계) */
  menus?: readonly TrainingMenuRead[];
  /** [섬 특훈] 단추의 우정 수를 아직 읽는 중(메뉴를 막 열었음). 끝내 못 읽었으면 false */
  specialReading?: boolean;
  /** 못 받은 힌트(`missingHints`) */
  missing?: readonly MissingHint[];
  support?: (id: string) => AdviceSupport | undefined;
  /** 육성 일정이 있는 레이스와 육성마 카드의 적성(7 = A). 못 읽었으면 없음 */
  races?: readonly Race[];
  aptitudes?: Aptitudes | null;
  /**
   * 육성마의 팬 수 목표(`Character.fanGoals`): 그 턴까지 모을 총 팬 수. 시나리오가 목표를 따로 정하거나(`ownGoals`) 시나리오를
   * 모르면 넘기지 않는다
   */
  fanGoals?: readonly { turn: number; fans: number }[] | undefined;
  /** 이번 턴의 기믹 가운데 보이는 것(사용자가 고친 값). actions = 그 턴에 할 행동(앞이 추천, 뒤가 대안) */
  gimmicks?: readonly { name: string; actions?: readonly GimmickAction[] }[];
  /** 바로 앞 턴까지 쉬지 않고 이은 레이스 수(`racesInRow`). 2 이상이면 적어도 그만큼이다. 모르면 null */
  racesInRow?: number | null;
  /** 이 턴 앞까지 우정 훈련을 한 적이 있는지(`usedFriendship`). 모르면 null */
  usedFriendship?: boolean | null;
  /** 인자작이면 목표 스탯을 쓰지 않고 못 받은 힌트를 모두 센다 */
  factorRun?: boolean;
  /** 인자작 덱에서 뺀 스킬(같은 계열까지). 살 스킬로 세지 않는다 */
  excluded?: ReadonlySet<string>;
  /** 이번 턴에 눌러 본 섬 특훈의 상승량(무인도). 안 눌러 봤으면 없음 */
  specialGains?: SpecialGains | null;
  /** 배운 스킬의 수만큼 강해지는 덱의 카드. 자료를 못 읽었으면 없음 */
  skillBonus?: SkillBonusInput | null;
}

export interface StatGap {
  stat: StatName;
  value: number;
  target: number;
  /** 모자란 양. 앞으로 꼭 들어올 것(coming)은 뺐다 */
  gap: number;
  /** 평가회처럼 정해진 이벤트로 적어도 들어올 양 */
  coming: number;
  /** 목표가 상한보다 높아 상한까지만 셌으면 그 상한 */
  cap?: number;
}

/**
 * 켜고 끄는 단위(사용자 선택). condition = 휴식·합숙 전 회복·외출·양호실, race = 목표의 팬 수를 채우는 레이스, bond = 우정 훈련·우정 쌓기, hints = 훈련의 `!`,
 * scenario = 시나리오 값, stats = 모자란 스탯, skills = 스킬 구입, events = 남은 이벤트, compare = 훈련 비교 표
 */
export const ADVICE_GROUPS = [
  'condition',
  'race',
  'bond',
  'hints',
  'scenario',
  'stats',
  'skills',
  'events',
  'compare',
] as const;
export type AdviceGroup = (typeof ADVICE_GROUPS)[number];

/** 훈련에서 받을 수 있는 핵심 힌트. supportId = 주는 카드(하나로 좁혀졌을 때만), names = 남은 필수·핵심 힌트(인자작이면 남은 힌트 모두) */
export interface HintReason {
  supportId: string | null;
  names: string[];
}

/** 눌러 본 훈련 하나에서 아는 것. 끈 종류와 모르는 것은 0·null·false */
export interface TrainingFacts {
  stat: StatName;
  /** 평가회까지 여유가 없는데 이번에 건설 계획을 채움. 평가회까지 남은 턴 */
  plan: number | null;
  friendship: boolean;
  /** 우정 훈련을 켜는 서포트 수. 얼굴을 못 읽었으면 null */
  friends: number | null;
  /** 우정을 쌓을 서포트 수(2명 이상일 때만). more = 못 읽은 얼굴이 있어 더 많을 수 있음 */
  bond: number;
  bondMore: boolean;
  hint: HintReason | null;
  /** 목표에 모자란 스탯을 채우는 양의 합. 목표를 쓸 수 없거나 상승량·실패율을 못 읽었으면 null */
  fill: number | null;
  /** 스탯마다 채우는 양(모자란 스탯만) */
  fills: Partial<Record<StatName, number>>;
  skillPt: number | null;
  /** 스킬 Pt가 이 훈련을 고를 이유가 됨: 모자란 Pt(`pointGap`). 인자작이면 모자란지 몰라도 이유이고, 그때는 0. 아니면 null */
  needPt: number | null;
  /** `needPt`에서 뺀, 정해진 이벤트로 앞으로 들어올 Pt */
  comingPt?: number;
  /** % */
  failRate: number | null;
  /** 눌러 볼 만하다고 보는 실패율의 상한(%). `SAFE_FAIL`이고, 합숙 마지막 턴의 우정 훈련만 더 높다 */
  safeFail: number;
  /** 화면의 표에 보이는 값. '모든 면에서 앞선다'는 말은 여기서도 못한 점이 없을 때만 한다. 못 읽었거나 덜 읽었으면 null */
  shown: {
    friends: number | null;
    /** 쌓을 서포트의 실제 인원(`bond`는 2명부터 이유로 센다) */
    bond: number | null;
    mark: boolean | null;
    /** 다섯 스탯의 상승 합 */
    gain: number | null;
  };
  /** 스탯의 상한에 걸려 실제로는 오르지 않는 양의 합. 없거나 상한을 모르면 칸이 없다 */
  overCap?: number;
  /** 못 읽었거나 덜 읽은 점. 이것이 있으면 모든 점에서 앞선다고 하지 않는다 */
  unknown: TrainingPoint[];
}

/** 훈련끼리 견주는 점. 앞이 먼저다 */
export const TRAINING_POINTS = [
  'plan',
  'fail',
  'friendship',
  'bond',
  'hint',
  'fill',
  'skillPt',
] as const;
export type TrainingPoint = (typeof TRAINING_POINTS)[number];

/** 인자작: 힌트가 우정보다 먼저다. 목표를 쓰지 않아 채우는 양은 늘 없고, 그 자리를 스킬 Pt가 대신한다 */
export const FACTOR_POINTS: readonly TrainingPoint[] = [
  'plan',
  'fail',
  'hint',
  'friendship',
  'bond',
  'fill',
  'skillPt',
];

/** 이사장 우정(B10a). met = 채움, short = 마지막으로 봤을 때 모자람. 그 뒤에 이벤트로 올랐을 수 있다 */
export type DirectorBond = 'met' | 'short';

/** 고유 스킬 레벨이 오르는 팬 수 기준. 총 팬 수를 읽지 못해 모자란지는 모른다 */
export interface FanMilestone {
  /** 이 턴까지 */
  turn: number;
  fans: number;
  /** 이사장 우정도 있어야 하는 기준이고, 채웠는지 아는 만큼(`directorBond`). 모르면 없음 */
  director?: DirectorBond;
}

export interface RaceChoice {
  kind: 'race';
  /**
   * goal = 목표의 팬 수가 모자람, first = 시나리오가 훈련보다 레이스를 먼저 둠, fans = 팬 수 기준이 남음,
   * weak = 눌러 본 훈련에 우정·쌓기·핵심 힌트가 없음, points = weak이면서 채울 스탯도 없고 스킬 Pt가 모자람,
   * light = 눌러 본 훈련의 우정이 많아야 1명이고 스킬 Pt도 적음, recover = 체력이 낮지만 이 턴 뒤의 평가회가 회복해 줌
   */
  why: 'goal' | 'first' | 'fans' | 'weak' | 'points' | 'light' | 'recover' | 'gimmick';
  /** goal: 목표까지 맞는 레이스가 열리는 턴이 이번뿐 */
  last: boolean;
  /** last이지만 그 사이에 계승이 있어, 적성이 오르면 나갈 레이스가 더 있을 수 있음 */
  mayGrow?: true;
  /** goal: 모자란 팬 수 */
  fansLeft: number | null;
  /** fans: 다음 기준 */
  milestone: FanMilestone | null;
  /** recover: 회복하는 양 */
  recover?: number;
  /** 이기면 쓰는 체력. 확인하지 못한 시나리오면 null */
  cost: number | null;
  /** 이어 나가면 불이익이 있을 수 있는 턴 */
  streakRisk: boolean;
  /** 바로 앞까지 적어도 이만큼 이어 나갔음(1 이상이고 불이익이 있을 수 있는 턴일 때만) */
  inRow?: number;
  terrain: Race['terrain'];
  distance: DistanceType;
  /** 이번 턴의 맞는 레이스(등급 순). 팬 수가 모자란 것이 확실한 레이스는 뺀다 */
  names: string[];
  /** 필요한 팬 수를 채웠는지 모르는 레이스: `names`와 같은 자리에 필요한 팬 수, 채웠거나 필요한 수를 모르면 null. 모두 null이면 없음 */
  needs?: (number | null)[];
}

/** 출주표에 넣은 이번 턴의 레이스. 사용자가 정한 것이라 적성이나 등급으로 거르지 않는다 */
export interface EntryChoice {
  kind: 'race';
  why: 'entry';
  raceId: string;
  /** 레이스 자료를 못 불러왔으면 null */
  name: string | null;
  cost: number | null;
  /** 체력이 낮으면 그 체력 */
  lowEnergy: number | null;
  /** 팬 수가 모자란 것이 확실하면 필요한 팬 수 */
  fansShort?: number;
  /** 이어 나가면 불이익이 있을 수 있음. table = 앞 턴도 출주표에 있음, unknown = 앞 턴이 레이스였는지 모름 */
  streak: 'table' | 'unknown' | null;
  /** `RaceChoice.inRow`와 같음 */
  inRow?: number;
}

/** 정해진 때에 꼭 오는 이벤트. 그 턴의 행동 뒤에 온다 */
export interface FixedEvent {
  /** 육성 끝이면 `END_TURN` */
  turn: number;
  /** 모든 스탯에 더해지는 양. 1200을 넘은 스탯에는 절반 */
  stats: number;
  skillPt: number;
  energy?: number;
}

/** 시나리오가 공통 순서에서 바꾸는 것. 시나리오 하나 = `scenarios/`의 파일 하나. 없는 칸은 공통 순서다 */
export interface ScenarioStyle {
  fixed?: readonly FixedEvent[];
  /**
   * 7~8월이 보통의 여름 합숙이다. [원정] 개선문까지 나온 "다른 시나리오"는 모두 그렇다. 개선문은 원정으로 바뀌고, 그 뒤의
   * 시나리오는 확인하지 못했다
   */
  camp?: true;
  /** 파이널즈가 합숙이다: 외출이 따로 없고 휴식이 의욕도 올린다 */
  finalsCamp?: true;
  /** 휴식과 일반 외출을 하지 않는다. 이 턴에만 체력을 채운다 */
  refill?: readonly Turns[];
  /** 레이스에 나갈 수 없는 턴 */
  noRace?: readonly Turns[];
  /** 우정 훈련의 서포트가 이보다 적으면 레이스가 훈련보다 먼저 */
  raceBelow?: number;
  /** 훈련보다 먼저 둘 레이스의 가장 낮은 등급 */
  firstRace?: Race['grade'];
  /** 눌러 본 훈련에 우정·쌓기·핵심 힌트가 없을 때 대안으로 낼 레이스의 가장 낮은 등급 */
  weakRace?: Race['grade'];
  /** 데뷔 뒤, 우정 1명뿐인 훈련보다 스탯 합이 이만큼 더 오르고 다른 점도 못하지 않은 훈련이 먼저다. 본육성만 */
  biggerGain?: number;
  /**
   * 우정 쌓기(2명 이상)가 우정 훈련보다 먼저인 때. 데뷔 전에는 늘, 데뷔 뒤 주니어에는 본육성에서 우정 1명인 훈련보다만 먼저다
   */
  bondFirst?: true;
  /** 여름 합숙의 마지막 턴에 우정 훈련이면 감수하는 실패율. 본육성만 */
  lastCampFail?: number;
  /** 우정이 많아야 1명이고 스킬 Pt가 모두 이보다 적으면 레이스를 훈련보다 먼저 추천한다. 핵심 힌트가 있어도 같고, 쌓을 우정이 있으면 대안으로만 낸다. 본육성만 */
  raceUnderPt?: number;
  /** 이 턴부터 체력이 낮으면 외출이 휴식보다 먼저(합숙 기간은 뺀다). 본육성만 */
  outingFrom?: number;
  /** 건설 Pt가 있어 평가회가 빠듯하면 휴식을 대안으로 내지 않는다 */
  restBuildsNothing?: true;
  /** 이만큼 이어 나갔으면 목표도 출주표도 아닌 레이스는 대안으로만. 없으면 `MAX_STREAK` */
  maxStreak?: number;
  /** 고유 스킬이 총 팬 수로 오름 */
  fans?: true;
  /** 시니어 4월의 고유 스킬 레벨에 이사장 우정이 필요 없음 */
  noDirector?: true;
  /** 이기면 쓰는 체력 */
  raceCost?: number;
}

/** 턴 범위(양 끝 포함). 한 해 24턴, 한 달 2턴 */
export type Turns = readonly [from: number, to: number];

/** 이번 턴에 할 수 있는 행동 하나와 그 이유. gimmick = 이 행동을 권하는 이번 턴 기믹의 이름(GDE-04) */
export type TurnChoice = Action & {
  gimmick?: string;
  /** 추천에만: 하나 더 눌러 보면 추천이 뒤집힐 수 있는 훈련. 추천이나 대안이 이미 눌러 보기이면 없다 */
  more?: StatName;
  /**
   * 하면 지금 가진 특훈권이 버려짐. 훈련이면 true, 다음 턴의 목표 레이스까지 하면 버려지면 race. 레이스는 메인의 건설 Pt로 아는 만큼이다: sure = 버려짐, if = 특훈권이 있으면
   * 버려짐(있는지 아직 모름), true = 버려질 수 있음(레이스의 건설 Pt를 모름)
   */
  ticket?: true | 'sure' | 'if' | 'race';
  /** 훈련에만: 이 훈련으로는 특훈권이 버려지지 않아 섬 특훈은 다음 턴에 해도 됨 */
  later?: true;
  /** 섬 특훈에만: 우정이 오르는 것도 이유임 */
  builds?: true;
  /** 섬 특훈에만: 하면 우정 훈련을 켤 수 있게 되는 서포트가 있어, 데뷔 전의 우정 쌓기보다 먼저 둠 */
  opens?: true;
  /** 외출에만: 무인도의 터커 외출에서 고를 것. book = 건설 Pt가 오르는 책, photo = 오르지 않는 사진집(특훈권이 버려질 수 있음) */
  tucker?: 'book' | 'photo';
  /** 외출에만: 덱의 서포트와 외출하면 다음 턴의 특기율이 오름. 남은 외출마다 오르는 양이 다르면 true(몇 번째인지 모름) */
  specialty?: number | true;
};

/** why가 gimmick이면 기믹이 권해서이고 다른 이유는 없다 */
type Action =
  /** minFail = 눌러 본 훈련의 가장 낮은 실패율. 안 눌러 봤거나 못 읽었으면 null */
  | { kind: 'rest'; why: 'energy'; energy: number; minFail: number | null }
  | { kind: 'rest'; why: 'camp'; energy: number }
  | { kind: 'rest'; why: 'gimmick' }
  | { kind: 'outing'; why: 'gimmick' }
  /** 합숙 중에는 외출이 없고 휴식이 의욕도 올린다 */
  | { kind: 'rest'; why: 'mood'; mood: Mood }
  | { kind: 'outing'; why: 'low'; mood: Mood }
  /** 체력이 낮고, 이 시나리오에서는 외출이 휴식보다 먼저다. 남은 외출의 횟수는 모른다 */
  | { kind: 'outing'; why: 'energy'; energy: number }
  /** 휴식과 일반 외출이 없는 시나리오에서 체력을 채워 두는 외출. 기믹이 권하는데 체력을 못 읽었으면 null */
  | { kind: 'outing'; why: 'refill'; energy: number | null }
  /** 무인도: 건설 Pt를 올리지 않고 다음 턴의 섬 특훈을 기다림(대안에만) */
  | { kind: 'outing'; why: 'save' }
  /** 육성 메인의 [양호실]이 켜져 있음. 어떤 상태 이상인지는 모른다 */
  | { kind: 'infirmary'; why: 'lit' }
  | RaceChoice
  | EntryChoice
  /**
   * 무인도의 섬 특훈. friendship = 우정 훈련이 충분히 모임, expiring = 다음 특훈권이 이번이나 다음 훈련에 나옴, camp = 클래식
   * 합숙이 시작되면 특훈권이 사라짐, final = 파이널즈 앞에서 쓸 수 있는 마지막 턴, leftover = 시니어 합숙 뒤에 남은 특훈권, opens = 하면 우정 훈련을 켤 수 있게 되는 서포트가 있음(데뷔 전), spare = 아껴도 됨(다른 대안이 없을 때의 대안). friends = 단추의 `우정 n명`. hint = 단추의 `!`
   */
  | {
      kind: 'special';
      why: 'friendship' | 'expiring' | 'camp' | 'final' | 'leftover' | 'opens' | 'spare';
      friends: number | null;
      hint: boolean;
      /** expiring: 다음 턴의 목표 레이스로 버려짐. any = 이번 턴에 무엇을 하든, training = 훈련을 하면 */
      race?: 'any' | 'training';
    }
  /** 눌러 보기. reread = 눌러 봤지만 실패율을 못 읽었고, 읽으면 추천이 바뀔 수 있음. 나머지는 아직 안 눌러 본 훈련: 우정 훈련(무지개 테두리)이거나 `!`가 떴고 덱에 핵심 힌트(names)가 남음 */
  | {
      kind: 'press';
      why: 'friendship' | 'hint' | 'gimmick' | 'reread';
      stats: StatName[];
      names: string[];
    }
  | {
      kind: 'training';
      facts: TrainingFacts;
      /** 이번 턴에 눌러 본 훈련 수 */
      seen: number;
      /** 눌러 본 훈련 가운데 모자란 스탯을 가장 많이 채움. 스탯 = 그 스탯도 가장 많이 채움, all = 합만. 채울 스탯이 없어 Pt로 고르면 skillPt = 스킬 Pt가 가장 많음 */
      fillsMost: StatName | 'all' | 'skillPt' | null;
      /** 눌러 본 훈련 가운데 혼자 실패율이 0%(나머지도 모두 읽음) */
      onlySafe: boolean;
      /** 눌러 본 다른 훈련보다 모든 점에서 낫거나 같음 */
      best: boolean;
      /** 우정이 1명인 이 훈련(stat)보다 스탯 합이 by만큼 더 올라 먼저 둠 */
      over?: { stat: StatName; by: number };
      /** 대안일 때: 추천보다 나은 점(by = 그 차이)과 못한 점 */
      versus?: { better: TrainingPoint; by: number | null; worse: TrainingPoint };
    };

/** 턴을 쓰지 않는 알림 하나. 문구는 화면이 만든다 */
export type Advice =
  /**
   * 무인도: 평가회 전에 건설 계획을 채울 여유가 없음. fills = 눌러 본 훈련 가운데 이번에 채우는 것.
   * pace = 눌러 본 훈련의 양으로 매 턴 지을 때: short 남은 턴 안에 어려움, exact 남은 턴을 모두 써야 채움,
   * ticket 첫 섬 특훈권까지만 해도 남은 턴을 모두 씀(완성까지는 모른다)
   */
  | {
      kind: 'island-plan';
      evalTurns: number;
      fills: StatName[];
      pace: 'short' | 'exact' | 'ticket';
    }
  | { kind: 'stat-gap'; first: StatGap; second: StatGap | null }
  | {
      kind: 'buy-skills';
      skillPt: number;
      /** 지금 Pt로 함께 살 수 있는 핵심 스킬 */
      names: string[];
      /** 파이널즈 */
      ending: boolean;
      /** 덱에 있는, 배운 스킬의 수만큼 강해지는 카드 */
      bonusCards?: SupportSkillBonus[];
      /** names 가운데 먼저 배우면 card가 강해지는 것 */
      early?: Pick<SkillBonusAdvice, 'card' | 'learned'> & { names: string[] };
    }
  | { kind: 'key-events'; supportId: string; names: string[] };

/** 규칙 하나. 근거가 되는 값이 없으면 null */
export type AdviceRule = (i: AdviceInput) => Advice | null;
