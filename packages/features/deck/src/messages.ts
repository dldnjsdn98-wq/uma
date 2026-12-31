/** 덱 화면 문구(docs/05 6장: 버튼은 동사, 라벨은 명사, 메시지는 한 줄) */
import type {
  CardBlock,
  FactorBenefit,
  MainDeckWarning,
  PickReason,
  RequiredState,
  TargetStatus,
} from '@uma/domain/deck';
import type { SupportSkillBonus, SupportType } from '@uma/schema/data';
import { RENTAL_SLOT } from './store.ts';

const n0 = (v: number) => Math.round(v).toLocaleString('ko-KR');
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** 흰 스킬인데 주는 서포트를 못 찾음 */
const NO_ROUTE = {
  label: '경로 미확인',
  help: '서포트 카드 경로를 찾지 못했어요. 획득 불가로 단정하지는 않아요',
};

/** 덱 카드가 주지만 고를 수 없는 스킬 */
const CHOICE_HELP = '덱 카드가 주지만, 더 챙기는 다른 선택지와 함께 고를 수 없어요';

/** 덱으로 얻는지의 상태. 따로 챙길 스킬, 필수 스킬, 카드 찾기에서 같은 말을 쓴다 */
const STATUS = {
  deck: '덱',
  body: '본체',
  choice: '다른 선택지',
  owned: '자리 부족',
  rental: '대여 후보',
  inherit: NO_ROUTE.label,
} satisfies Record<TargetStatus, string>;
const STATUS_HELP: Partial<Record<TargetStatus, string>> = {
  choice: CHOICE_HELP,
  owned: '보유 카드에 있지만 덱에 자리가 없어요',
  rental: '보유하지 않은 카드에만 있어요. 대여 칸 후보예요',
  inherit: NO_ROUTE.help,
};

const BONUS_SKILL = {
  speed: '속도',
  accel: '가속',
  recovery: '회복',
} satisfies Record<SupportSkillBonus['skill'], string>;
const BONUS_KIND = {
  training: '트레이닝 효과',
  speed: '스피드 보너스',
  stamina: '스태미나 보너스',
  power: '파워 보너스',
  guts: '근성 보너스',
  wit: '지능 보너스',
  skillPt: '스킬 Pt 보너스',
} satisfies Record<SupportSkillBonus['bonus']['kind'], string>;

/** 마지막 글자의 받침으로 조사를 고른다. 한글이 아닌 기호(○, ! 등)는 건너뛰고 본다 */
function josa(words: string, closed: string, open: string): string {
  const last = /[가-힣](?=[^가-힣]*$)/.exec(words)?.[0];
  return words + (last && (last.charCodeAt(0) - 0xac00) % 28 ? closed : open);
}
/** 이름 두 개와 나머지 수 */
const some = (names: readonly string[]) =>
  names.length > 3 ? `${names.slice(0, 2).join(', ')} 외 ${names.length - 2}개` : names.join(', ');

export const m = {
  /** 화면·메뉴 이름. 탭 이름(인자작 덱·본육성 덱)과 구분한다 */
  title: '덱',
  /** 화면 제목 */
  headline: (got: number, all: number) =>
    !all
      ? '성능이 좋은 카드로\n덱을 골랐어요'
      : got === all
        ? `핵심 스킬 ${all}개를\n모두 챙길 수 있어요`
        : `핵심 스킬 ${all}개 중\n${got}개를 챙길 수 있어요`,
  conditions: '추천 조건',
  choices: '고를 이벤트 선택지',
  /** 행 오른쪽의 수 */
  count: (n: number) => `${n}개`,
  loadingStep: {
    data: '카드와 스킬 자료를 불러오고 있어요',
    goal: '목표에 맞는 스킬을 고르고 있어요',
    ownership: '보유한 카드를 불러오고 있어요',
    design: '덱을 짜고 있어요',
  },
  loadFailed: '카드와 스킬 자료를 불러오지 못했어요',
  retry: '다시 시도',
  saveFailed: '저장하지 못했어요',
  noGoal: '목표를 정하면\n덱을 골라 드려요',
  goalFailed: '목표를 계산하지 못했어요',
  ownershipFailed: '보유한 카드를 불러오지 못했어요',
  setGoal: '목표 정하기',
  tabs: { factor: '인자작 덱', main: '본육성 덱', compare: '비교' },
  compareWhat: { label: '비교할 것', factor: '인자', perf: '카드 성능' },
  trainee: {
    label: '인자작 대상',
    placeholder: '육성 우마무스메 이름',
    pick: '대상 고르기',
    clear: '비우기',
    plan: '가계도 계획',
    clearPlan: '계획 해제',
    planHelp: '가계도가 넘긴 새로 육성할 개체예요. 목표 스킬을 반드시 남기도록 설계해요',
  },
  basis: {
    label: '성능 기준',
    mine: '내 돌파',
    max: '풀돌',
    help: '내 돌파: 보유 돌파로 계산(미입력은 0돌, 대여 칸은 풀돌). 풀돌: 모두 풀돌로 계산',
  },
  shrewd: {
    label: '수완가',
    help: '육성 중 수완가(스킬 Pt 10% 할인)를 가정해요. 금색 스킬까지 올리기 쉬워져 그 하위 흰 스킬을 더 높게 봐요',
  },
  actions: { reset: '고정 해제', clearOverrides: '덮어쓰기 해제' },
  stat: {
    coverage: '목표 핵심 스킬',
    requiredNote: (got: number, all: number) =>
      got === all
        ? `필수로 정한 ${all}개를 모두 챙겨요`
        : `필수로 정한 ${all}개 중 ${got}개를 챙겨요`,
    deck: '덱 점수',
    deckHelp: '덱 6장이 주는 목표 스킬 가치와 성능의 합이에요. 같은 목표에서 덱끼리 비교할 때 써요',
    coverageHelp: '목표의 필수·핵심 스킬 중 이 덱과 인자작 대상 본체로 얻는 비율',
    guideHelp: (name: string, source: 'guide' | 'lists', filled: boolean) =>
      `‘${name}’의 ${source === 'guide' ? '스킬 우선순위' : '필수·추천 순서'}를 먼저 챙겨요. 금색 스킬은 하위 흰 스킬로 바꿔요${filled ? '. 나머지는 목표 점수가 높은 스킬이에요' : ''}`,
  },
  guideNote: (got: number, all: number) =>
    got === all
      ? `공략에서 꼽은 ${all}개가 모두 들어 있어요`
      : `공략에서 꼽은 ${all}개 중 ${got}개가 들어 있어요`,
  guideSkill: '공략',
  guideFallback: '공략',
  slot: {
    rental: '대여',
    empty: '빈칸',
    locked: '고정',
    unowned: '미보유',
    skills: (n: number) => (n ? `스킬 ${n}개` : '성능 보완'),
    none: '새 목표 스킬 없음',
    label: (i: number) => (i === RENTAL_SLOT ? '6번(대여)' : `${i + 1}번`),
  },
  reason: {
    fixed: '직접 고정',
    must: '미확보 필수 스킬 확보',
    fresh: '새 목표 스킬과 성능 균형',
    performance: '훈련·Pt 성능 보완',
  } satisfies Record<PickReason, string>,
  status: STATUS,
  statusHelp: STATUS_HELP,
  /** 주는 카드가 있지만 덱에 쓸 수 없음 */
  blocked: {
    rarity: 'R·SR 제외 중',
    trainee: '대상과 같은 캐릭터',
    unreleased: '미출시',
  } satisfies Record<CardBlock, string>,
  blockedHelp: {
    rarity: 'R·SR 카드가 줘요. 추천 조건의 고급에서 ‘R·SR도 후보에 넣기’를 켜면 쓸 수 있어요',
    trainee: '인자작 대상과 같은 캐릭터의 카드라 덱에 넣을 수 없어요',
    unreleased: '아직 나오지 않은 카드가 줘요',
  } satisfies Record<CardBlock, string>,
  tree: { title: '카드별 스킬' },
  missing: {
    title: '따로 챙길 스킬',
    none: '이 덱으로 모두 챙길 수 있어요',
    required: (n: number) => `챙기지 못한 필수 ${n}개는 아래 필수 스킬에 있어요`,
  },
  required: {
    title: '필수 스킬',
    state: {
      banned: '대회 금지',
      mismatch: '조건 불일치',
      unique: '고유',
      parent: '계승',
      upper: '상위 스킬',
      ...STATUS,
    } satisfies Record<RequiredState, string>,
    help: {
      banned: '이 대회에서 금지된 스킬이에요',
      mismatch: '이 레이스·각질에서는 발동 조건이 맞지 않아요',
      unique: '본체 고유·진화 스킬이라 인자나 구입으로 얻을 수 없어요. 따로 확인해 주세요',
      parent: '다른 우마무스메의 고유 스킬이라 부모로 계승해야 얻어요',
      upper:
        '금색 등 흰 인자로 남길 수 없는 스킬이에요. 카드가 주면 육성 중에는 얻을 수 있어요. 하위 흰 스킬로 이어지는지 따로 확인해 주세요',
      ...STATUS_HELP,
    } as Partial<Record<RequiredState, string>>,
    /** 계승 고유의 도움말 뒤에 붙인다 */
    parentCards: (names: string) => `. 부모 후보: ${names}`,
  },
  excluded: {
    title: '뺀 스킬',
    help: '이 목표의 인자작 덱에서만 빠져요',
    restore: '다시 넣기',
    restoreOne: (name: string) => `${name} 다시 넣기`,
    restoreAll: '모두 다시 넣기',
  },
  overlap: {
    skip: '본육성에서 얻는 스킬 빼기',
    help: '본육성 덱과 최종 주자로 얻을 수 있는 스킬은 챙기지 않아요. 힌트와 이벤트는 확률이라 못 얻을 수도 있어요. 직접 필수로 넣은 스킬은 그대로 챙겨요',
    title: '본육성에서 얻는 스킬',
    mark: '본육성에서 얻음',
    noDeck: '본육성 덱을 정하면 겹치는 스킬을 빼고 추천해요',
    setDeck: '본육성 덱 정하기',
    nothingTitle: '인자작으로 더 챙길\n스킬이 없어요',
    nothingLeft: '원하는 스킬을 모두 본육성에서 얻을 수 있어요',
  },
  options: {
    heading: '덱 고르기',
    title: (n: number) => `추천 ${n}`,
    mine: '고른 덱',
    /** 첫 추천과 다른 점 한 줄. 스킬이 많으면 앞의 둘만 적는다 */
    diff: (more: readonly string[], less: readonly string[]) => {
      const object = more.length > 0 && josa(some(more), '을', '를');
      const topic = less.length > 0 && josa(some(less), '은', '는');
      return object && topic
        ? `추천 1보다 ${object} 더 얻고 ${topic} 따로 챙겨요`
        : object
          ? `추천 1보다 ${object} 더 얻어요`
          : `추천 1과 달리 ${topic} 따로 챙겨요`;
    },
    diffTitle: '추천 1과 다른 스킬',
    more: '더 얻어요',
    less: '따로 챙겨요',
    use: '이 덱 쓰기',
    got: '챙기는 스킬',
    used: '이 덱을 써요',
    restored: '추천 덱으로 되돌렸어요',
    chosen: '직접 고른 덱을 쓰고 있어요',
    back: '추천 덱으로 되돌리기',
    lost: (names: string) => `지금은 쓸 수 없는 카드가 있어요: ${names}`,
  },
  how: { hint: '훈련 힌트', event: '이벤트' },
  swap: { title: (n: number) => `바꿔 넣을 카드 ${n}` },
  extra: { title: '추가 후보', none: '더 얻을 수 있는 카드가 없어요' },
  advanced: {
    title: '고급',
    weighting: '스킬 가중치',
    goal: '목표 기반',
    fixed: '현행 고정(1000/60/40)',
    lower: 'R·SR도 후보에 넣기',
    weights: '점수 비중',
    skill: '스킬',
    hint: '힌트',
    pt: 'Pt 보조',
    training: '훈련 보조',
  },
  drawer: {
    gains: '얻는 목표 스킬',
    overlap: '다른 카드와 겹치는 스킬',
    parts: '점수',
    total: '가중 합계',
    lb: '돌파',
    why: '고른 이유',
    sameType: (n: number, mul: number) => `같은 유형 ${n}장, 성능 ×${mul.toFixed(2)}`,
    lock: '이 칸에 고정',
    unlock: '고정 해제',
    replace: '다른 카드로',
    replacePlaceholder: '서포트 이름',
    route: { hint: '힌트', event: '이벤트' },
    level: (step: number) => (step === 4 ? '풀돌' : `${step}돌`),
    unsetLevel: (step: number) => `미입력, ${step}돌로 계산`,
    mustMark: '필수',
    bookmarkMark: '북마크',
    exclude: '제외',
    candidates: '얻을 수 있는 카드',
  },
  skillBonus: {
    title: '스킬을 배울수록 강해지는 카드',
    line: ({ skill, maxSkills, bonus }: SupportSkillBonus) =>
      `${BONUS_SKILL[skill]} 스킬을 ${maxSkills}개까지 배울수록 ${BONUS_KIND[bonus.kind]}가 올라요`,
    count: (skill: SupportSkillBonus['skill'], n: number) =>
      `나올 수 있는 핵심 ${BONUS_SKILL[skill]} 스킬 ${n}개`,
    countHelp:
      '본육성 덱과 최종 주자로 얻을 수 있는 필수·핵심 스킬이에요. 같은 계열은 하나로 세요. 고유 스킬처럼 카드가 세는지 모르는 것은 빼서 더 많을 수 있어요',
  },
  main: {
    runner: '최종 주자',
    noRunner: '목표에서 최종 주자를 정하면 본체 스킬도 반영해요',
    slot: (i: number) => (i === RENTAL_SLOT ? '6번 대여' : `${i + 1}번`),
    slotTitle: (i: number) =>
      i === RENTAL_SLOT ? '6번 칸에 빌릴 카드' : `${i + 1}번 칸에 넣을 카드`,
    empty: '본육성에 쓸 카드를\n골라 주세요',
    headline: (n: number) => `본육성에서 핵심 스킬\n${n}개를 얻을 수 있어요`,
    headlineNone: '본육성 덱에 핵심 스킬을\n주는 카드를 더해 보세요',
    tray: '본육성 덱',
    /** 덱이 비었을 때 / 카드를 넣은 뒤의 주요 버튼 */
    fill: '공략 편성으로 채우기',
    next: '인자작 덱 고르기',
    clear: '비우기',
    obtainable: (n: number) => `얻을 수 있는 스킬 ${n}개`,
    help: '여기서 얻을 수 있는 스킬과 같은 계열은 인자작 덱에서 챙기지 않아요. 인자작 덱 탭에서 끌 수 있어요',
    skillsTitle: (n: number) => `본육성에서 얻을 수 있는 스킬 ${n}개`,
    unsuitable: '목표 부적합',
    filter: {
      title: '카드 필터',
      type: '유형',
      rarity: '등급',
      ownedOnly: '대여 칸도 보유만',
      help: '유형·등급을 고르면 선택기에 그 카드만 나와요. 1~5번은 항상 보유 카드만이에요',
    },
    presetsTitle: '공략 편성',
    applyPreset: '이 편성 적용',
    presetApplied: (label: string) => `본육성 덱에 넣었어요: ${label}`,
    undo: '되돌리기',
    missing: (n: number) => `미보유 ${n}장`,
    missingHelp: '미보유 카드는 한 장만 대여 칸에 넣고, 나머지는 빈칸으로 둬요',
    gained: '새로 얻는 스킬',
    lost: '잃는 스킬',
    noDelta: '지금 덱과 얻는 목표 스킬이 같아요',
  },
  warnings: {
    empty: (s: number) => `${s + 1}번이 비었어요`,
    'duplicate-character': (s: number, o: number) => `${s + 1}번과 ${o + 1}번이 같은 캐릭터예요`,
    'runner-character': (s: number) => `${s + 1}번이 최종 주자와 같은 캐릭터예요`,
    unowned: (s: number) => `${s + 1}번은 보유 카드만 쓸 수 있어요. 대여는 6번 한 칸이에요`,
  },
  warningText(w: MainDeckWarning): string {
    switch (w.code) {
      case 'duplicate-character':
        return this.warnings['duplicate-character'](w.slot, w.other);
      default:
        return this.warnings[w.code](w.slot);
    }
  },
  compare: {
    scope: '범위',
    scopes: {
      priority: '추천 후보',
      all: '모든 스킬',
      required: '필수(충돌 포함)',
      special: '별도 경로',
    },
    scopeHelp: {
      priority: '덱이 노리는 목표 스킬',
      all: '이 목표에서 발동하는 흰 인자 스킬 전부',
      required:
        '필수로 지정한 스킬 전부. 금지·조건 불일치·고유처럼 덱으로 챙길 수 없는 것도 보여 줘요',
      special: '서포트 카드가 아닌 경로(육성 카드 본체, 시나리오 전용)로 얻는 스킬',
    },
    scenario: '시나리오 전용',
    search: '스킬 검색',
    col: {
      name: '스킬',
      grade: '등급',
      benefit: '인자 이득',
      factor: '인자작 경로',
      main: '본육성 경로',
      required: '필수',
      bookmark: '북마크',
    },
    empty: '조건에 맞는 스킬이 없어요',
  },
  benefit: {
    priority: '우선 후보',
    'main-dup': '본육성 중복',
    fixed: '본체 확보',
    'no-route': '경로 없음',
  } satisfies Record<FactorBenefit, string>,
  route: {
    hint: '힌트',
    event: '이벤트',
    innate: '본체 기본',
    awakening: '본체 각성',
    unique: '본체 고유',
    evolution: '본체 진화',
    cardEvent: '본체 이벤트',
  },
  perf: {
    cardA: '카드 1',
    cardB: '카드 2',
    level: '돌파',
    mine: '내 돌파',
    step: (s: number) => (s === 4 ? '풀돌(4돌)' : `${s}돌`),
    unset: '미입력',
    comparedAt: (s: number) => `${s}돌로 비교`,
    metric: '효과',
    relative: '상대 지표',
    relativeHelp: '같은 등급·유형 카드의 풀돌 최댓값 대비 비율(0~100)의 평균',
    missing: '자료 없음',
    pick: '비교할 카드를 골라 주세요',
    notOwned: '미보유(풀돌로 계산)',
  },
  grades: { required: '필수', core: '핵심', nice: '있으면 좋음', none: '불필요' },
  types: {
    speed: '스피드',
    stamina: '스태미나',
    power: '파워',
    guts: '근성',
    wit: '지능',
    friend: '친구',
    group: '그룹',
  } satisfies Record<SupportType, string>,
  metrics: {
    skillPt: '스킬 Pt 보너스',
    hintLevel: '힌트 Lv 증가',
    hintRate: '힌트 발생률 증가',
    race: '레이스 보너스',
    training: '트레이닝 효과',
    friendship: '우정 보너스',
    motivation: '의욕 효과',
    specialty: '특기율 증가',
    bond: '초기 우정도',
    initialPt: '초기 스킬 Pt',
  },
  groups: { hint: '힌트', pt: 'Pt 보조', training: '훈련 보조' },
  n0,
  pct,
  coverageValue: (covered: number, total: number) => `${covered}/${total}`,
  deckLabel: (n: number, ratio: number) => `추천 덱 ${n}장, 목표 핵심 스킬 ${pct(ratio)}`,
  planApplied: '가계도 계획으로 설계해요',
  mainDeckApplied: '본육성 덱에 공략 편성을 넣었어요',
  overridden: (n: number) => `덮어쓰기 ${n}개`,
};
