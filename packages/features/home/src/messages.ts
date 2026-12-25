/** 홈 화면 문구(docs/05 6장: 짧게, 해요체) */
export const m = {
  title: '홈',
  goal: {
    title: '현재 목표',
    none: '목표가 아직 없어요',
    set: '목표 정하기',
    open: '목표 보기',
  },
  todo: {
    title: '다음 할 일',
    none: '지금 할 일은 모두 마쳤어요',
    goal: '다음 대회로 목표 바꾸기',
    collection: '보유 등록하기',
    deck: '본육성 덱 짜기',
    breed: (n: number) => `인자작 ${n}명 남음`,
    factors: '인자 평가에 개체 넣기',
  },
  events: {
    title: '다가오는 일정',
    none: '다가오는 일정이 없어요',
    estimated: '예상',
    ongoing: '진행 중',
    until: (day: string) => `${day}까지`,
    all: '미래시에서 모두 보기',
  },
  recent: {
    title: '최근 개체',
  },
  paces: { escape: '대도주', '1': '도주', '2': '선행', '3': '선입', '4': '추입' } as Record<
    string,
    string
  >,
};
