/**
 * 보유 화면 문구(docs/05 6장): 버튼은 동사 2~5자, 라벨은 명사, 메시지는 한 줄, 가운뎃점 나열 금지.
 */
export const m = {
  title: '보유',
  import: '가져오기',
  tabs: { label: '보유 종류', cards: '육성 우마무스메', supports: '서포트 카드' },
  stats: {
    cards: '육성마',
    ssr: 'SSR',
    full: '풀돌 SSR',
    unset: '돌파 미입력',
    cardsHelp: '도감 수는 미출시 포함 설정을 따라요',
    unit: (total: number) => `/ ${total}`,
  },
  search: '이름, 의상, ID 검색',
  view: { label: '보기', costume: '의상별', character: '캐릭터별' },
  filter: {
    label: '필터',
    owned: '보유',
    unowned: '미보유',
    unset: '돌파 미입력',
    rarityLabel: '등급',
    all: '전체',
    lbLabel: '돌파',
    lbAll: '돌파 전체',
    lb: (n: number) => `${n}돌`,
  },
  types: {
    speed: '스피드',
    stamina: '스태미나',
    power: '파워',
    guts: '근성',
    wit: '지능',
    friend: '친구',
    group: '그룹',
  } as Record<string, string>,
  count: (n: number) => `${n}종`,
  /** 서포트 타일 부제: 특기 유형 + 의상(#08) */
  supportSubtitle: (type: string, title: string) => `${type} ${title}`,
  empty: '조건에 맞는 카드가 없어요',
  clearFilters: '필터 지우기',
  loadFailed: '데이터를 불러오지 못했어요',
  retry: '다시 시도',
  saveFailed: '저장하지 못했어요. 다시 시도하세요',
  character: {
    ownedOf: (owned: number, total: number) => `${owned}/${total}`,
    ownAll: '모두 보유',
    clearAll: '모두 해제',
  },
  support: {
    owned: '보유',
    limitBreak: '돌파',
    unset: '미입력',
    level: '레벨',
    levelUnsetHelp: '돌파를 모르면 0돌로 계산해요',
    assumed: '모두 보유, 풀돌 가정',
    unsetTip: '돌파를 입력하지 않았어요. 눌러서 입력하세요',
  },
  lbOption: (n: number) => `${n}`,
  release: {
    estimated: '출시(추정)',
    estimatedNote: (date: string, user: boolean) =>
      `한국 출시일 미확인, 예상 ${date}(${user ? '사용자 보정' : '기본 모델'})`,
  },
} as const;
