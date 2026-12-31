/** 줄이 나뉘지 않는 빈칸: 좁은 패널에서 이름과 수가 떨어지지 않게 */
const NB = '\u00a0';

/** 버블 패널 문구 */
export const M = {
  title: '가져오기',
  pause: '일시정지',
  resume: '다시 시작',
  counts: (cards: number, supports: number, factors: number) =>
    `우마무스메${NB}${cards} · 서포트${NB}${supports} · 인자${NB}${factors}`,
  total: (n: number) => `${n}종`,
  pick: '회차 추천',
  own: '본인 인자',
  lines: (n: number) => `인자${NB}${n}개`,
  /** 앞말이 이미 '본인 인자'일 때 */
  count: (n: number) => `${n}개`,
  others: (n: number) => `외${NB}${n}명`,
  /** 이름을 모르는 본인 개체가 여럿 */
  people: (n: number) => `본인${NB}${n}명`,
  apply: '본인 인자 저장',
  willSkip: (n: number) => `확실하지 않은 ${n}줄은 빼고 저장해요`,
  didSkip: (n: number) => `확실하지 않은 ${n}줄은 앱에 남겼어요`,
  applied: (n: number) => (n > 0 ? `인자 ${n}개를 저장했어요` : '저장할 인자가 없어요'),
  appliedPartly: (n: number) => `인자 ${n}개만 저장했어요`,
  applyFailed: '저장하지 못했어요',
  edited: '앞에 저장한 인자를 고치셨어요. 새로 읽은 줄은 앱에서 넣어 주세요',
  openApp: '앱 열기',
  undo: '되돌리기',
  undone: (n: number) => (n > 0 ? '되돌림' : '되돌릴 것이 없어요'),
  undoFailed: '되돌리지 못했어요',
  kept: '고치셨거나 쓰고 있는 인자는 그대로 두었어요',
  covered: '패널이 화면을 가려요. 패널을 옮기거나 접어 주세요',
  ownerHidden: '누구의 인자인지 몰라요. 패널을 접거나 옮겨 위쪽 초상을 보여 주세요',
  diag: '인식 진단',
  close: '닫기',
} as const;
