/** 버블 패널 문구 */
export const M = {
  title: '가져오기',
  pause: '일시정지',
  resume: '다시 시작',
  counts: (cards: number, supports: number, factors: number) =>
    `우마무스메 ${cards} · 서포트 ${supports} · 인자 ${factors}`,
  own: '본인 인자',
  lines: (n: number) => `인자 ${n}개`,
  apply: '본인 인자 저장',
  willSkip: (n: number) => `확실하지 않은 ${n}줄은 빼고 저장해요`,
  didSkip: (n: number) => `확실하지 않은 ${n}줄은 앱에 남겼어요`,
  applied: (n: number) => (n > 0 ? `인자 ${n}개 저장됨` : '저장할 인자가 없어요'),
  appliedPartly: (n: number) => `인자 ${n}개만 저장됨`,
  applyFailed: '저장하지 못했어요',
  close: '닫기',
} as const;
