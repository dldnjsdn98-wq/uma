/** 계승 인자 선택(TRN-16) 문구. `m.inherit`로 쓴다. 이유의 길이는 `view.ts`가 맞춘다 */
export const inherit = {
  title: '계승 인자 선택',
  setting: '우마플랜 구독 중',
  /** 화면의 순서 */
  offer: (k: 0 | 1) => `후보 ${k + 1}`,
  same: '비슷함',
  unsure: '추천 없음',
  /** 버블의 문장(T30) */
  sameLine: '두 후보가 비슷해요',
  unsureLine: '어느 쪽이 나은지 아직 몰라요',
  unknownSkill: '알 수 없는 스킬',
  reason: {
    aptitude: (names: string) => `목표에 쓰는 ${names} 적성이 더 올라요`,
    key: (skills: string) => `필수·공략 ${skills} 힌트를 더 받아요`,
    core: (skills: string) => `핵심 ${skills} 힌트를 더 받아요`,
    skill: (by: string) => `아직 못 받은 스킬의 힌트를 ${by} 더 받을 수 있어요`,
    level: (by: string) => `목표에 쓰는 스킬의 힌트 Lv이 모두 더해 ${by} 높아요`,
    /** 인자작 */
    anyLevel: (by: string) => `못 배운 스킬의 힌트 Lv이 모두 더해 ${by} 높아요`,
    stat: (by: string) => `목표에 모자란 스탯을 모두 더해 ${by} 더 채워요`,
  },
  why: {
    same: '견주는 기준이 모두 같아요. 마음에 드는 쪽을 골라 주세요',
    unread: '못 읽은 줄이 있어 어느 쪽이 나은지 알 수 없어요',
    'no-stat': '목표 스탯과 견줄 수 없어요. 나머지 기준은 모두 같아요',
    'no-goal': '목표를 정하면 어느 쪽이 나은지 견줄 수 있어요',
  },
  /** ⓘ: 고르지 않은 쪽이 나은 점 */
  better: (k: 0 | 1, points: string) => `후보 ${k ? '2가' : '1이'} 나은 점: ${points}`,
  point: {
    aptitude: (names: string) => `${names} 적성`,
    key: (by: string) => `필수·공략 스킬 ${by}`,
    core: (by: string) => `핵심 스킬 ${by}`,
    skill: (by: string) => `못 받은 스킬 ${by}`,
    level: (by: string) => `힌트 Lv ${by}`,
    stat: (by: string) => `모자란 스탯 ${by}`,
  },
  help: {
    main: '목표 적성, 필수·공략 스킬, 핵심 스킬, 힌트 Lv, 모자란 스탯 순으로 견줘요',
    factor: '인자작이라 못 받은 스킬 수, 힌트 Lv 순으로 견줘요',
    aptitude: '지금 적성은 읽지 못해, 이미 충분한지는 알 수 없어요',
  },
  count: (n: number) => `${n}개`,
  atLeast: (text: string) => `${text} 이상`,
  diff: (n: number) => `두 후보에서 다른 것 ${n}`,
  what: '항목',
  /** 견줄 때 세지 않은 힌트: 목표에 쓰지 않거나 더 받을 것이 없음 */
  unused: '세지 않음',
  aim: '목표',
  aptitudeRow: (name: string) => `${name} 적성`,
  levelUp: (n: number) => `Lv +${n}`,
  up: (n: number) => `+${n}`,
  none: '없음',
  unread: '못 읽음',
} as const;
