/** 버블 패널 문구 */
export const M = {
  title: '가져오기',
  pause: '일시정지',
  resume: '다시 시작',
  counts: (cards: number, supports: number, factors: number) =>
    `우마무스메 ${cards} · 서포트 ${supports} · 인자 ${factors}`,
} as const;
