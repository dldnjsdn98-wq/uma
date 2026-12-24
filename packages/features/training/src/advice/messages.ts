/** 추천 행동 문구(TRN-13). `m.advice`로 쓴다. 특정 훈련을 누르라고 하지 않는다 */
/** 스탯 이름 + 이·가(근성·지능만 받침이 있다) */
const subject = (stat: string) => stat + (/[성능]$/.test(stat) ? '이' : '가');
const n = (v: number) => v.toLocaleString('ko-KR');

export const advice = {
  title: '추천',
  toggle: '추천 보기',
  choose: '보일 추천 고르기',
  groups: {
    condition: '체력과 의욕',
    bond: '우정',
    hints: '훈련 힌트',
    scenario: '시나리오',
    stats: '모자란 스탯',
    skills: '스킬 구입',
    events: '남은 이벤트',
    compare: '훈련 비교',
  },
  why: '추천 이유',
  lowEnergy: {
    title: '휴식',
    reason: (e: number) => `체력 ${e}%`,
    help: '체력이 50 이하면 훈련이 실패할 수 있어요',
  },
  beforeCamp: {
    title: '합숙 전 체력 회복',
    reason: (e: number) => `체력 ${e}%, 7월부터 합숙`,
    help: '합숙에서는 모든 훈련이 5레벨이에요. 6월에 휴식이나 외출로 체력을 채워 두세요',
  },
  lowMood: {
    title: '외출',
    campTitle: '휴식',
    reason: (mood: string) => `의욕 ${mood}`,
    help: '의욕은 훈련과 레이스에 영향을 줘요. 외출하면 의욕이 오를 수 있어요',
    campHelp: '합숙 중에는 외출이 없고, 휴식하면 체력 40과 의욕 1단계를 회복해요',
  },
  training: {
    friendship: (n: number | null) => (n != null && n > 1 ? `우정 훈련 ${n}명` : '우정 훈련'),
    bond: (n: number, more: boolean) => `우정 쌓을 서포트 ${n}명${more ? ' 이상' : ''}`,
    friendshipUnseen: '우정 훈련, 아직 안 눌러 봄',
    hintAt: (stats: string, names: string) => `${stats}에 힌트 표시, 덱에 남은 핵심 ${names}`,
    hintFrom: (card: string, names: string) => `${card} 힌트, 남은 핵심 ${names}`,
    hint: (names: string) => `힌트 표시, 덱에 남은 핵심 ${names}`,
    fail: (rate: number | null) => (rate == null ? '실패율 못 읽음' : `실패 ${rate}%`),
    help: {
      friendship: '무지개 테두리가 뜬 훈련이에요. 우정 훈련은 스탯이 더 많이 올라요',
      bond: '클래식 6월까지는 게이지가 주황색이 아닌 서포트가 2명 이상 있는 훈련으로 우정을 쌓아요',
      hint: '!는 힌트를 줄 수 있다는 표시예요. 어느 스킬이 나올지는 알 수 없어요',
    },
  },
  statGap: {
    title: (stat: string) => `${subject(stat)} 가장 모자람`,
    reason: (gap: number) => `${n(gap)} 남음`,
    next: (stat: string) => `, 다음은 ${stat}`,
    help: (target: number) => `공략의 목표(${n(target)})와 견줬어요. 육성이 끝날 때의 값이에요`,
  },
  buySkills: {
    title: '스킬 구입 확인',
    reason: (names: string, pt: number) => `${n(pt)} Pt로 ${names}`,
    help: '힌트를 받은 핵심 스킬 가운데 지금 Pt로 살 수 있는 것이에요',
    endingHelp: '파이널즈예요. 힌트를 받은 핵심 스킬을 살 Pt가 남아 있어요',
  },
  keyEvents: {
    title: (card: string) => `${card} 이벤트 남음`,
    help: '남은 이벤트에서 얻을 수 있는 핵심 스킬이에요. 선택지에 따라 달라요',
  },
  /** 무인도의 값 */
  island: {
    /** goal = 남은 양이 어디까지인지. 모르면 말하지 않는다 */
    gain: (
      stat: string,
      pt: number | null,
      left: number | null,
      goal: 'ticket' | 'plan' | null,
    ) => {
      const to = goal === 'ticket' ? '특훈권까지' : goal === 'plan' ? '완성까지' : '앞으로';
      const reached = goal === 'ticket' ? '섬 특훈권' : '계획 완성';
      const rest = left == null ? [] : left === 0 && goal ? [reached] : [`${to} ${n(left)}`];
      return [stat, ...(pt == null ? [] : [`+${pt}`]), ...rest.map((x) => `(${x})`)].join(' ');
    },
    gains: (list: readonly string[]) => `건설 Pt ${list.join(', ')}`,
    done: '계획 달성',
    evalTurns: (t: number) => `평가회까지 ${t}턴`,
    fills: (stats: string) => `건설 계획을 이번에 채우는 훈련: ${stats}`,
    pace: {
      short: '눌러 본 훈련으로는 남은 턴 안에 건설 계획을 채우기 어려움',
      exact: '남은 턴을 모두 훈련해야 건설 계획을 채움',
      ticket: '첫 섬 특훈권까지만 해도 남은 턴을 모두 훈련해야 함',
    },
    help: '눌러 본 훈련 가운데 건설 Pt가 가장 많이 오르는 양으로 남은 턴을 따졌어요',
  },
  compare: {
    title: '눌러 본 훈련',
    most: (names: readonly string[]) => subject(names.join(', ')),
    mostReason: '모자란 스탯을 가장 많이 채움',
    training: '훈련',
    fill: '목표',
    fail: '실패',
    unseen: '안 봄',
    unread: '못 읽음',
    help: '이번 턴에 눌러 본 훈련만 견줘요. 줄어드는 체력은 보지 않아요',
    marksHelp:
      '이름 옆은 우정 훈련, 우정을 쌓을 서포트 수(클래식 6월까지), !(힌트)예요. 가려져서 못 읽은 것은 ?예요',
    friendship: '우정',
    bondUnknown: '우정 모름',
    friendshipUnknown: '우정 훈련인지 모름',
    hint: '힌트',
    fillHelp: '목표 칸은 공략의 목표에 모자란 스탯을 채우는 양이에요',
  },
  more: (first: string, rest: number) => (rest > 0 ? `${first} 외 ${rest}개` : first),
} as const;
