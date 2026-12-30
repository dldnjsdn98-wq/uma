/**
 * 미래시 화면 문구(docs/05 10장: 기능별 messages.ts).
 * 규칙(docs/05 6장): 버튼은 동사 2~5자, 라벨은 명사·마침표 없음, 메시지는 한 줄,
 * 가운뎃점 나열·화살표 금지. 값이 들어가는 문구는 함수로 둔다.
 */
import type { FutureEventKind, IncomeCategory, IncomeGroup, RunningStyle } from '@uma/schema/data';

const n = (v: number) => v.toLocaleString('ko-KR');
/**
 * 날짜 표기(UI 점검 #26): 기준 해와 같으면 `12월 15일`, 다르면 `27년 1월 8일`. 앱 안 모든 날짜를 이것으로 쓴다
 * (레일 눈금은 달만 `12월`).
 */
export const fmtDate = (iso: string, ref?: string): string => {
  const [y, mo, d] = iso.split('-').map(Number) as [number, number, number];
  const md = `${mo}월 ${d}일`;
  return ref && ref.slice(0, 4) === iso.slice(0, 4) ? md : `${String(y).slice(2)}년 ${md}`;
};

export const WEEK = ['일', '월', '화', '수', '목', '금', '토'] as const;

/** 그래프 가로축(1년 안): 연도 없이 `1월 6일` */
export const fmtDay = (iso: string): string =>
  `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;

const pct = (p: number) => `${p >= 0.995 && p < 1 ? '99' : Math.round(p * 100)}%`;

const STYLE_LABEL: Record<RunningStyle, string> = {
  '1': '도주',
  '2': '선행',
  '3': '선입',
  '4': '추입',
};

export const m = {
  title: '미래시',
  tabs: {
    label: '미래시',
    plan: '계획',
    events: '일정',
    calc: '계산',
  },
  /** 계산 탭 안의 두 계산 */
  calc: { label: '계산 종류', income: '기간 수입', odds: '기대값' },
  more: '더 보기',
  next: {
    /** 계획 탭의 문장 제목 */
    title: (pulls: number) => `다음 픽업에서\n${n(pulls)}연을 뽑을 수 있어요`,
    helpLabel: '뽑을 수 있는 횟수',
    help: '그때까지 모은 재화를 모두 쓸 때. 티켓은 픽업 종류에 맞는 것만 세요',
    parts: (jewels: number, tickets: number, free: number) =>
      [
        `쥬얼 ${n(jewels)}연`,
        tickets ? `티켓 ${n(tickets)}연` : null,
        free ? `무료 ${n(free)}연` : null,
      ]
        .filter(Boolean)
        .join(', '),
  },
  actions: {
    exportCsv: 'CSV 내보내기',
    exported: 'CSV를 저장했어요',
    exportFailed: 'CSV를 저장하지 못했어요. 다시 시도해 주세요',
    setGoal: '목표로 정하기',
    goalSet: '목표로 정했어요',
    /** 대회 목록을 못 읽어 코스로만 정했을 때 */
    goalSetByCourse: '목표로 정했어요. 날씨와 계절은 목표에서 골라 주세요',
    goalFailed: '목표로 정하지 못했어요. 다시 시도해 주세요',
    hide: '숨기기',
    hidden: '숨겼어요',
    restore: '되돌리기',
    add: '추가',
    added: '추가했어요',
    save: '저장',
    saved: '저장했어요',
    cancel: '취소',
    saveFailed: '저장하지 못했어요. 다시 시도해 주세요',
    retry: '다시 시도',
  },
  overrides: {
    title: (n: number) => `내가 바꾼 항목 ${n}`,
    kind: '변경',
    kinds: { hidden: '숨김', edited: '고침', added: '추가' },
    none: '바꾼 항목이 없어요',
    remove: '지우기',
    undone: '되돌렸어요',
    edit: '고치기',
    editHelp: '고친 값은 내 기기에만 저장돼요. 되돌리면 데이터 값으로 돌아가요',
    editRank: '랭크 보상은 고치면 고정 보상이 돼요',
    editDaily: '매일·매주·매월 수입은 고칠 수 없어요',
  },
  purchase: {
    title: '구매 계획',
    package: '패키지',
    period: '기간',
    from: '시작',
    fromHelp: '비우면 처음부터',
    to: '끝',
    toHelp: '비우면 계속',
    count: '횟수',
    countHelp: (days: number) => `한 번에 ${days}일. 비우면 기간 안에서 계속 다시 사요`,
    repeat: '계속',
    times: (n: number) => `${n}회`,
    range: (from: string | null, to: string | null) =>
      from === null && to === null
        ? '항상'
        : `${from ? fmtDate(from) : '처음'} ~ ${to ? fmtDate(to) : '계속'}`,
    remove: '구매 일정 지우기',
    none: '구매 계획 없음',
    summary: (n: number) => `구매 계획 ${n}건`,
  },
  reward: {
    rankBased: '랭크 기준',
    unknown: '보상 미확인',
    noRest: '티켓, 조각 없음',
    between: '이 픽업 전 수입',
    daily: '매일 수입',
  },
  loading: '불러오는 중',
  loadFailed: '미래시 데이터를 읽지 못했어요',
  res: {
    jewels: '쥬얼',
    charTickets: '육성마 티켓',
    supportTickets: '서포트 티켓',
    shards: '무지개 조각',
  },
  resShort: {
    jewels: '쥬얼',
    charTickets: '육성마 티켓',
    supportTickets: '서포트 티켓',
    shards: '조각',
  },
  badge: { estimated: '예상', basis: '예상 근거', short: '부족', past: '종료' },
  state: {
    title: '계산 조건',
    /** 계산 조건 행의 설명 */
    contents: '랭크, 구매 계획, 내가 바꾼 항목',
    base: '기준일',
    baseHelp: '비우면 오늘(한국 시간)',
    holdings: '보유',
    /** 접은 보유 줄 제목. 0인 재화는 뺀다 */
    holdingsLine: (parts: string[], base: string | null) =>
      `보유 ${parts.length ? parts.join(', ') : '없음'}${base ? `, 기준일 ${fmtDate(base)}` : ''}`,
    ranks: '랭크·등급',
    circle: '서클 등급',
    teamRace: '팀 레이스 클래스',
    cm: '챔피언스 미팅 예상 성적',
    loh: '리그 오브 히어로스 예상 등급',
    products: '과금 상품',
    dailyPack: '데일리 쥬얼팩',
    dailyPackDate: '쥬얼팩 구매일',
    pass: '트레이닝 패스',
    passPremium: '프리미엄',
    passNormal: '일반',
    selectTicket: '선택권',
    heukwoo: '흑우팩',
    medalShop: '메달 상점',
    monthlyShop: '월초 상점 교환',
    monthlyChar: '육성마 티켓 교환 수',
    monthlySupport: '서포트 티켓 교환 수',
    expected: '기대값',
    expectedHelp:
      '단순: 고정 쥬얼 / 계산: 천장 포함 확률로 구한 기대 쥬얼(육성마 1장, 서포트 풀돌)',
    simple: '단순',
    calc: '계산',
    simpleChara: '육성마 기대 쥬얼',
    simpleSupport: '서포트 기대 쥬얼',
    horizon: '계획 끝',
    horizonHelp: '비우면 기준일부터 1년',
  },
  plan: {
    targets: '픽업 대상',
    targetAlt: (banner: string, i: number) => `${banner} 대상 ${i}`,
    note: '메모',
    summary: '계획 요약',
    income: '기간 수입',
    spend: '지출',
    final: '최종 잔액',
    shortBanners: '부족 픽업',
    chart: (min: number) => `쥬얼 잔액 추이, 최저 ${n(min)}`,
    chartTitle: '쥬얼 잔액',
    empty: '앞으로 예정된 픽업이 없어요',
    dDay: (d: number) => (d === 0 ? 'D-day' : `D-${d}`),
    ongoing: (end: string | null, ref?: string) =>
      end ? `진행 중, ${fmtDate(end, ref)}까지` : '진행 중',
    free: (v: number) => `무료 ${n(v)}연`,
    freeLabel: '무료 연차',
    pull: '뽑기',
    pool: '풀',
    poolChara: '육성마',
    poolSupport: '서포트',
    poolBoth: '둘 다',
    useChar: '육성마 티켓 사용',
    useSupport: '서포트 티켓 사용',
    extra: '추가 쥬얼',
    extraHelp: '과금 등으로 더 쓸 쥬얼. 뽑기를 끄더라도 사용 쥬얼에 더해요',
    stones: '한계돌파석 사용',
    stonesHelp: (k: number) => `1개 = 조각 ${k}개`,
    override: '사용 쥬얼 직접 입력',
    overrideHelp: '비우면 기대값에서 티켓과 무료 연차 몫을 뺀 값',
    targetLb: '목표 돌파',
    ownedLb: '보유 돌파',
    ownedLbHelp: '비우면 보유 목록에서 읽어요. 직접 넣으면 이 값이 우선',
    /** 확률 앞에 붙는 보유 표시 */
    ownedNote: (o: {
      pool: 'chara' | 'support';
      ownedFrom: string | null;
      ownedLimitBreak: number | null;
    }) =>
      o.ownedFrom === 'unknown'
        ? '(돌파 미입력) '
        : o.ownedLimitBreak === null
          ? ''
          : o.pool === 'chara'
            ? '(보유) '
            : `(보유 ${o.ownedLimitBreak}돌) `,
    available: '시작 시점 보유',
    after: '사용 후',
    planned: (v: number) => `사용 예정 ${n(v)}`,
    shortBy: (v: number, unit: string) => `${unit} ${n(v)} 부족`,
    odds: (one: number, target: number, copies: number) =>
      copies > 1 ? `1장 ${pct(one)}, ${copies}장 ${pct(target)}` : `확보 ${pct(one)}`,
    pullsCount: (v: number) => `${n(v)}회`,
    addBanner: '픽업 추가',
    bannerName: '픽업 이름',
    originalName: '원래 이름',
    start: '시작',
    end: '종료',
    kind: '종류',
  },
  income: {
    from: '시작',
    to: '끝',
    rangeHelp: '시작일과 끝일을 모두 넣어 더해요',
    category: '수입원',
    group: '분류',
    count: '횟수',
    total: '총합',
    empty: '이 기간에 수입이 없어요',
    detail: '항목',
    addItem: '수입 추가',
    itemName: '이름',
    date: '날짜(한국)',
  },
  odds: {
    pool: '풀',
    copies: '목표 장수',
    copiesHelp: '서포트 풀돌은 5장. 이미 가진 장수와 한계돌파석만큼 줄여요',
    owned: '보유 돌파',
    ownedNone: '미보유',
    stones: '한계돌파석',
    budget: '예산',
    jewels: '쥬얼',
    tickets: '티켓',
    free: '무료 연차',
    mean: '기대 횟수',
    median: '중앙값',
    p90: '90% 지점',
    max: '천장 상한',
    success: '예산으로 달성할 확률',
    cost: (pulls: number, jewels: number) => `${n(pulls)}회, ${n(jewels)} 쥬얼`,
    chart: (mean: number) => `달성 확률 누적, 기대 ${n(Math.round(mean))}회`,
    split: '두 픽업에 나누기',
    splitHelp: '위 예산의 뽑기 횟수를 두 픽업에 나눌 때 각각 확보할 확률(육성마 1장, 서포트 풀돌)',
    splitA: 'A 픽업 풀',
    splitB: 'B 픽업 풀',
    splitTotal: '총 횟수',
    colA: 'A 횟수',
    colB: 'B 횟수',
    probA: 'A 확보',
    probB: 'B 확보',
    both: '둘 다',
    checkMc: '몬테카를로 확인',
    mcResult: (mean: number, diff: number) =>
      `몬테카를로 기대 ${n(Math.round(mean))}회, 정확 계산과 차이 ${diff.toFixed(2)}회`,
  },
  events: {
    title: (past: boolean) => (past ? '지난 일정까지' : '다가오는 일정'),
    /** 접은 고르기 제목: 지금 보이는 것 */
    filter: (kinds: number, past: boolean) =>
      `${kinds ? `종류 ${kinds}개` : '모든 종류'}${past ? ', 지난 일정 포함' : ''}`,
    view: '보기',
    list: '목록',
    calendar: '달력',
    kinds: '종류',
    all: '전체',
    period: '기간',
    upcoming: '앞으로',
    includePast: '지난 일정 포함',
    date: '한국',
    jpDate: '일본',
    name: '이름',
    summary: '요약',
    course: (track: string | null, ground: string | null, dist: number | null) =>
      [
        track,
        ground === 'turf' ? '잔디' : ground === 'dirt' ? '더트' : null,
        dist ? `${dist}m` : null,
      ]
        .filter(Boolean)
        .join(' '),
    overlap: '픽업과 겹침',
    source: '출처',
    reward: '보상',
    empty: '조건에 맞는 일정이 없어요',
    month: (y: number, mo: number) => `${y}년 ${mo}월`,
    prev: '이전 달',
    next: '다음 달',
    approx: '±7일',
    count: (v: number) => `${n(v)}건`,
    day: (date: string, v: number) => `${date}, 일정 ${n(v)}건`,
    emptyDay: '표시할 일정이 없어요',
    pastHidden: '지난 일정은 숨겨져 있어요',
    endUnknown: '종료일 미확인',
  },
  opinions: {
    title: '유튜버 의견',
    help: 'AI가 영상을 읽어 정리했고 사람이 대조하지 않았어요. 앱의 추천이 아니라 유튜버의 의견이에요',
    published: (date: string) => `${date} 영상`,
    basis: (account: string) => `${account} 기준`,
    video: (at: number | null) =>
      at === null ? '영상 보기' : `영상 ${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`,
    styles: (list: readonly RunningStyle[]) => list.map((s) => STYLE_LABEL[s]).join(', '),
  },
  scenarios: {
    title: '시나리오 비교',
    name: '시나리오',
    current: '지금 계획',
    pass: (premium: boolean) => (premium ? '패스 프리미엄' : '패스 일반'),
    pack: (on: boolean) => (on ? '쥬얼팩 구매' : '쥬얼팩 미구매'),
    noPull: '뽑지 않기',
    skip: (name: string) => `${name} 건너뛰기`,
    final: '최종 쥬얼',
    short: '부족 픽업',
    odds: '확보 확률',
    empty: '비교할 계획이 없어요',
  },
  csv: {
    header: [
      '픽업',
      '시작',
      '종료',
      '예상',
      '뽑기',
      '사용 예정 쥬얼',
      '보유 쥬얼',
      '보유 말티켓',
      '보유 서폿티켓',
      '보유 조각',
      '부족',
    ],
  },
  n,
  pct,
} as const;

export const CATEGORY_LABEL: Record<IncomeCategory, string> = {
  'daily-mission': '일일 미션',
  'daily-jewel-pack': '데일리 쥬얼팩',
  'team-race': '팀 레이스 보상',
  circle: '서클 보상',
  'scenario-login': '시나리오, 로그인 보상',
  'g1-mission': 'GⅠ 미션',
  'new-chara': '신캐 보상',
  'paka-live': '파카 라이브',
  'champions-meeting': '챔피언스 미팅',
  'league-of-heroes': '리그 오브 히어로스',
  'monthly-match': '먼슬리 매치',
  'training-pass': '트레이닝 패스',
  event: '이벤트',
  'racing-carnival': '레이싱 카니발',
  'legend-race': '레전드 레이스',
  'strongest-team': '노려라! 최강팀',
  'takion-research': '타키온 인자연구',
  'trainer-exam': '트레이너 기능 시험',
  'masters-challenge': '마스터즈 챌린지',
  misc: '기타',
  'package-select': '선택권',
  'package-heukwoo': '흑우팩',
  'monthly-shop': '월초 상점',
};

/** 수입원 분류(FUT-02). */
export const GROUP_LABEL: Record<IncomeGroup, string> = {
  routine: '상시',
  pvp: 'PVP',
  event: '이벤트',
  campaign: '캠페인',
  purchase: '과금',
};

export const EVENT_KIND_LABEL: Record<FutureEventKind, string> = {
  'champions-meeting': '챔피언스 미팅',
  'league-of-heroes': '리그 오브 히어로스',
  'legend-race': '레전드 레이스',
  'monthly-match': '먼슬리 매치',
  'team-race-season': '팀 레이스',
  'story-event': '스토리 이벤트',
  'racing-carnival': '레이싱 카니발',
  'strongest-team': '노려라! 최강팀',
  'takion-research': '타키온 인자연구',
  'trainer-exam': '트레이너 기능 시험',
  'masters-challenge': '마스터즈 챌린지',
  scenario: '시나리오',
  anniversary: '주년',
  campaign: '캠페인',
  'new-chara': '신캐릭터',
  gacha: '픽업',
  other: '기타',
};
