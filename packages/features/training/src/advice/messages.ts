/** 추천 행동 문구(TRN-13). `m.advice`로 쓴다. 이유의 길이는 `choice-text.ts`가 맞춘다 */
import { be } from '../josa.ts';

/** 스탯 이름 + 이·가(근성·지능만 받침이 있다) */
const subject = (stat: string) => stat + (/[성능]$/.test(stat) ? '이' : '가');
/** 스탯 이름 + 을·를 */
const object = (stat: string) => stat + (/[성능탯]$/.test(stat) ? '을' : '를');
const n = (v: number) => v.toLocaleString('ko-KR');
const man = (v: number) => `${n(v / 10_000)}만`;

export const advice = {
  title: '추천',
  toggle: '추천 보기',
  choose: '보일 추천 고르기',
  groups: {
    condition: '체력과 의욕',
    race: '레이스',
    bond: '우정',
    hints: '훈련 힌트',
    scenario: '시나리오',
    stats: '모자란 스탯',
    skills: '스킬 구입',
    events: '남은 이벤트',
    compare: '훈련 비교',
  },
  why: '추천 이유',
  pick: '추천',
  alt: '대안',
  /** 다섯을 다 눌러 보지 않았을 때 */
  scope: (seen: number) => `눌러 본 ${seen}개 중`,
  rest: {
    title: '휴식',
    energy: (e: number) => `체력 ${e}%예요. 50 이하면 훈련이 실패할 수 있어요`,
    energyFail: (e: number, fail: number) => `체력 ${e}%, 눌러 본 훈련은 실패율이 ${fail}%부터예요`,
    camp: (e: number) => `체력 ${e}%예요. 7월 합숙 전에 채워 두면 좋아요`,
    mood: (mood: string) => `의욕이 ${be(mood)}. 합숙에서는 휴식이 의욕도 올려요`,
    help: {
      energy: '휴식은 체력을 30, 50, 70 가운데 하나만큼 회복해요',
      camp: '합숙에서는 모든 훈련이 5레벨이에요. 6월에 휴식이나 외출로 체력을 채워 두세요',
      mood: '합숙 중에는 외출이 없고, 휴식하면 체력 40과 의욕 1단계를 회복해요',
    },
  },
  outing: {
    title: '외출',
    low: (mood: string) => `의욕이 ${be(mood)}. 외출하면 의욕이 오를 수 있어요`,
    weak: (mood: string) => `우정 훈련이 적은 턴이에요. 의욕은 ${be(mood)}`,
    refill: (e: number) => `체력 ${e}%예요. 7월 원정 전에 외출로 채워 두세요`,
    help: {
      low: '의욕은 훈련과 레이스에 영향을 줘요. 외출은 체력보다 의욕을 올리는 데 무게를 둬요',
      weak: '의욕은 훈련과 레이스에 영향을 줘요. 외출은 체력보다 의욕을 올리는 데 무게를 둬요',
      refill: '일반 외출이 아니라 사타케 메이와의 외출이에요',
    },
  },
  race: {
    title: '레이스',
    terrain: { turf: '잔디', dirt: '더트' },
    distance: { short: '단거리', mile: '마일', middle: '중거리', long: '장거리' },
    fans: (left: number | null) =>
      left == null ? '목표의 팬 수가 모자라요' : `목표까지 팬 ${n(left)}명 모자라요`,
    fit: (terrain: string, distance: string) => `${terrain}·${distance} 적성이 맞아요`,
    last: '맞는 레이스는 이번 턴뿐이에요',
    /** 레이스가 훈련보다 먼저인 시나리오 */
    first: '우정 훈련 2명이 안 되면 레이스로 성적 Pt를 모아요',
    weak: '눌러 본 훈련에 우정·핵심 힌트가 없어요',
    lonely: '우정 훈련 서포트가 2명이 안 돼요',
    quiet: '연구 Lv과 스킬 Pt를 얻어요',
    /** 팬 수 기준의 턴 */
    until: { 51: '시니어 2월 전반', 55: '시니어 4월 전반', 72: '시니어 12월 후반' } as Record<
      number,
      string
    >,
    milestone: (until: string, fans: number) => `${until}까지 팬 ${man(fans)}이 필요해요`,
    milestoneHelp: '고유 스킬 레벨이 오르는 팬 수예요. 이미 채웠는지는 화면에서 읽지 못해요',
    help: (names: string) => `기본 적성이 A 이상인 레이스: ${names}. 필요한 팬 수는 보지 않았어요`,
    win: (cost: number, pt: number | null) =>
      pt == null
        ? `이겨도 체력을 ${cost}쯤 써요`
        : `이기면 체력을 ${cost}쯤 쓰고 이벤트로 스킬 Pt ${pt}를 받아요(일본 서버 기준)`,
    streak:
      '목표 밖 레이스를 세 번째 이어 나가면 의욕이 떨어지거나 피부 트러블이 생길 수 있어요. 몇 번째인지는 세지 못해요',
  },
  special: {
    title: '섬 특훈',
    friendship: (n: number) => `우정 훈련 ${n}명이에요. 모든 스탯이 함께 올라요`,
    spare: (n: number) => `우정 훈련 ${n}명이에요. 특훈권은 아껴 둬도 돼요`,
    expiring: '다음 특훈권이 곧 나와요. 그 전에 쓰지 않으면 버려져요',
    help: '특훈권은 시니어 6월 평가회까지 한 장만 가질 수 있어요. 체력 소모와 실패율은 보지 않았어요',
    hint: '힌트 표시가 떴어요',
  },
  press: {
    title: (stats: string) => `${stats} 눌러 보기`,
    friendship: '무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요',
    hint: (names: string) => `힌트 표시가 떴어요. 남은 핵심: ${names}`,
  },
  training: {
    friendship: (c: number | null) => (c != null && c > 1 ? `우정 훈련 ${c}명` : '우정 훈련'),
    bond: (c: number, more: boolean) => `우정 쌓을 서포트 ${c}명${more ? ' 이상' : ''}`,
    plan: (turns: number) => `평가회까지 ${turns}턴`,
    fail: (rate: number | null) => (rate == null ? '실패율 모름' : `실패 ${rate}%`),
    /** 실패율로 문장을 맺는다 */
    failEnd: (rate: number | null) => (rate == null ? '실패율을 못 읽었어요' : `실패 ${rate}%예요`),
    anyStat: '스탯',
    /** 이유가 채우는 양뿐인데 실패할 수 있음 */
    /** 휴식 대신 낼 수 있는 지능 */
    instead: '실패율이 0%예요. 쉬는 대신 훈련할 수 있어요',
    fillBut: (sum: number) => `모자란 스탯을 ${sum}만큼 채우지만`,
    /** 문장을 맺는 말 */
    end: {
      plan: '이번에 건설 계획을 채워요',
      best: '눌러 본 훈련 중 모든 면에서 앞서요',
      safe: '눌러 본 훈련 중 혼자 실패율이 0%예요',
      most: (stat: string) => `모자란 ${object(stat)} 가장 많이 채워요`,
      friendship: '스탯이 평소보다 더 올라요',
      bond: '클래식 6월까지 쌓아 두면 좋아요',
      hint: '남은 핵심 힌트를 받을 수도 있어요',
      fill: (sum: number) => `모자란 스탯을 ${sum}만큼 채워요`,
    },
    /** 대안: 추천보다 실패율이 낮음. 그 값을 적는다 */
    lowerFail: (rate: number) => `실패율은 ${rate}%로 더 낮지만`,
    /** 대안: 추천보다 나은 점 */
    better: {
      plan: () => '건설 계획을 채우지만',
      friendship: (d: number | null) =>
        d == null ? '우정 훈련이지만' : `우정 서포트가 ${d}명 더 있지만`,
      bond: (d: number | null) => `우정 쌓을 서포트가 ${d}명 많지만`,
      hint: () => '핵심 힌트를 받을 수도 있지만',
      fill: (d: number | null) => `모자란 스탯을 ${d} 더 채우지만`,
      skillPt: (d: number | null) => `스킬 Pt가 ${d} 많지만`,
    },
    /** 대안: 추천보다 못한 점 */
    worse: {
      plan: '건설 계획은 못 채워요',
      friendship: '우정 훈련 서포트가 적어요',
      bond: '쌓을 우정이 적어요',
      hint: '핵심 힌트가 없어요',
      fill: '모자란 스탯은 덜 채워요',
      skillPt: '스킬 Pt가 적어요',
    },
    help: {
      scope: '이번 턴에 눌러 본 훈련만 견줘요',
      fail: (max: number) => `실패율 ${max}%까지는 눌러 볼 만하다는 공략을 따라요`,
      friendship: '무지개 테두리가 뜬 훈련이에요. 우정 훈련은 스탯이 더 많이 올라요',
      bond: '클래식 6월까지는 게이지가 주황색이 아닌 서포트가 2명 이상 있는 훈련으로 우정을 쌓아요',
      hint: (names: string) =>
        `!는 힌트를 줄 수 있다는 표시예요. 어느 스킬이 나올지는 알 수 없어요. 남은 핵심: ${names}`,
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
  /** 이 시나리오에서는: 추천의 ⓘ 끝에 붙는다. 읽지 못하는 값은 여기에만 적는다 */
  scenario: {
    common: '시나리오 공략은 아직 반영하지 않고 공통 순서로 골랐어요',
    line: (text: string) => `이 시나리오에서는: ${text}`,
    styles: {
      ura: '목표 밖 레이스도 3~4회는 나가 스킬 Pt와 팬을 모아요',
      aoharu:
        '목표 밖 레이스는 팬 수를 채울 1~3회면 충분해요. 특훈과 혼 폭발은 화면에서 읽지 못해요',
      climax:
        '칭호에 드는 레이스가 가장 먼저예요. 어느 레이스인지는 알려 주지 못해요. 보통 세 번 나가고 한 번은 쉬거나 훈련해요',
      'grand-live': '우정 훈련이 먼저예요. 레이스는 목표와 팬 수에 필요한 만큼만 나가요',
      'grand-masters':
        '우정 훈련과 목표 레이스는 조각을 2개 줘요. X2가 뜬 휴식·외출·레이스도 살펴보세요. X2는 화면에서 읽지 못해요',
      larc: '휴식과 일반 외출은 하지 않아요. 클래식 6월, 시니어 5월 후반~6월 전반에 체력을 채워요',
      uaf: '목표 밖 레이스는 나가지 않아도 돼요. 휴식·외출·레이스 다음 턴은 종목 레벨이 더 오르고, 지능 훈련도 체력을 써요(일본 서버 기준)',
      daihoshoku:
        '초반에는 우정을 쌓고 그 뒤에는 우정 훈련을 먼저 해요. 요리 Pt는 화면에서 읽지 못해요(일본 서버 기준)',
      mecha:
        '누를 훈련이 마땅치 않으면 레이스가 외출보다 나아요. 메카 기어와 게이지는 화면에서 읽지 못해요(일본 서버 기준)',
      legends: '지능 훈련으로 휴식을 줄여요. 지침 게이지는 화면에서 읽지 못해요(일본 서버 기준)',
      mujinto:
        '우정 훈련이 0~1명이면 레이스나 외출도 좋아요. 섬 특훈은 우정 훈련이 2~3명 이상일 때나 다음 특훈권이 나오기 전에 써요. 특훈권이 몇 장인지는 읽지 못해요(일본 서버 기준)',
    } as Record<string, string>,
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
