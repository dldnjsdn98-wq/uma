/** 이·가: 마지막 글자의 받침으로 고른다. 한글이 아니면 '가'(CLASSIC가) */
const subject = (word: string): string => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return `${word}${code >= 0 && code < 11172 && code % 28 > 0 ? '이' : '가'}`;
};

/** 홈 화면 문구(docs/05 6장: 해요체, 능동형, 아는 것만) */
export const m = {
  title: '홈',
  loading: '불러오는 중',
  /** 제목의 앞 구절. 예상 날짜는 '쯤'을 붙여 확실한 것처럼 말하지 않는다 */
  lead: {
    until: (race: string, days: number, estimated: boolean) =>
      `${race}까지 ${days}일${estimated ? '쯤' : ''},`,
    now: (race: string) => `${race} 기간이에요,`,
  },
  stepsLabel: '준비 단계',
  steps: { goal: '목표', main: '본육성 덱', factorDeck: '인자작 덱', factors: '인자' },
  /** 지금 할 차례: 제목 문장과 버튼 */
  turn: {
    goal: { sentence: '나갈 대회나 레이스를\n먼저 정해요', label: '목표 정하기' },
    main: { sentence: '본육성 덱을 짤 차례예요', label: '본육성 덱 짜기' },
    factorDeck: { sentence: '인자작 덱을 고를 차례예요', label: '인자작 덱 고르기' },
    breed: (n: number) => ({ sentence: `인자작이 ${n}명 남았어요`, label: '가계도 보기' }),
    factors: { sentence: '키운 개체의 인자를 넣을 차례예요', label: '인자 넣기' },
  },
  done: {
    sentence: '준비를 모두 마쳤어요',
    train: '육성 도우미 열기',
    runners: '주자 점검하기',
  },
  ended: {
    title: (race: string | null) => `${subject(race ?? '대회')} 끝났어요,\n다음 목표를 정해요`,
    action: '다음 목표 정하기',
  },
  run: {
    title: (turn: string) => `하던 육성이 있어요,\n${turn}까지 왔어요`,
    note: '이어서 안내해 드려요',
    action: '육성 이어 가기',
  },
  rowsLabel: '다른 할 일',
  rows: {
    collection: { label: '보유 등록하기', description: '가진 카드로만 추천해 드려요' },
    breed: (n: number) => ({ label: '가계도', description: `인자작이 ${n}명 남았어요` }),
    factors: { label: '인자 평가에 개체 넣기', description: '키운 개체의 인자를 견줘 드려요' },
    individuals: (n: number, recent: readonly string[]) => ({
      label: '인자 평가',
      description: `최근 ${recent.join(', ')}`,
      meta: `${n}개`,
    }),
  },
  events: {
    title: '다가오는 일정',
    none: '아직 알려진 일정이 없어요',
    all: '일정 모두 보기',
    ongoing: '진행 중',
    estimated: '예상 날짜',
    today: '오늘',
    tomorrow: '내일',
    day: (month: number, day: number) => `${month}월 ${day}일`,
    until: (day: string) => `${day}까지`,
    from: (day: string) => `${day}부터`,
  },
  grounds: { 1: '잔디', 2: '더트' } as Record<number, string>,
  paces: { escape: '대도주', '1': '도주', '2': '선행', '3': '선입', '4': '추입' } as Record<
    string,
    string
  >,
};
