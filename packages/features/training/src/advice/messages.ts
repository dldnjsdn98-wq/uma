/** 추천 행동 문구(TRN-13). `m.advice`로 쓴다. 이유의 길이는 `choice-text.ts`가 맞춘다 */
import type { SupportSkillBonus } from '@uma/schema/data';
import { be } from '../josa.ts';

/** 배운 스킬의 수만큼 강해지는 카드 */
const BONUS_SKILL = { speed: '속도', accel: '가속', recovery: '회복' } satisfies Record<
  SupportSkillBonus['skill'],
  string
>;
const BONUS_KIND = {
  training: '훈련 효과',
  speed: '스피드 보너스',
  stamina: '스태미나 보너스',
  power: '파워 보너스',
  guts: '근성 보너스',
  wit: '지능 보너스',
  skillPt: '스킬 Pt 보너스',
} satisfies Record<SupportSkillBonus['bonus']['kind'], string>;

/** 이름 + 이·가. 추천하는 행동과 스탯에 쓴다: 근성, 지능, 훈련, 휴식, 외출, 섬 특훈, 양호실, 후보 1만 받침이 있다 */
const subject = (name: string) => name + (/[성능련식출훈실1]$/.test(name) ? '이' : '가');
/** 스탯 이름 + 을·를 */
const object = (stat: string) => stat + (/[성능탯]$/.test(stat) ? '을' : '를');
const n = (v: number) => v.toLocaleString('ko-KR');
const man = (v: number) => `${n(v / 10_000)}만`;

const raceCost = (cost: number | null) =>
  cost == null ? '체력 소모는 아직 몰라요' : `이겨도 체력을 기본 ${cost} 써요`;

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
  /** 버블의 문장(T30). 게임 위 한 줄에는 쓰지 않는다 */
  say: {
    training: (stat: string) => `${stat} 훈련`,
    race: (name: string) => `${name} 레이스`,
    pick: (what: string) => `${subject(what)} 좋아요`,
    alt: (what: string) => `${what}도 괜찮아요`,
    can: (what: string) => `${what}도 할 수 있어요`,
    press: (stats: string, { again, too }: { again: boolean; too: boolean }) =>
      `${stats} 훈련${too ? '도' : '을'} ${again ? '다시 ' : ''}눌러 보세요`,
    seen: (n: number) =>
      n > 1 ? `눌러 본 훈련 ${n}개 중에서 골랐어요` : '훈련을 하나만 눌러 봤어요',
    more: (stat: string) => `${stat}도 눌러 보세요`,
    /** 아직 추천이 없을 때 */
    wait: {
      press: '훈련을 눌러 보면 골라 드려요',
      more: '훈련을 더 눌러 보면 골라 드려요',
      none: '이번 턴은 뚜렷한 추천이 없어요',
      race: '이번 턴은 목표 레이스예요',
    },
  },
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
    refill: (e: number | null) =>
      e == null
        ? '7월 원정 전에 외출로 체력을 채워 두세요'
        : `체력 ${e}%예요. 7월 원정 전에 외출로 채워 두세요`,
    energy: (e: number) => `체력 ${e}%예요. 외출이 남아 있으면 외출로 채워 두세요`,
    save: '발전 Pt를 아끼고 우정이 더 모일 때 섬 특훈을 노려요',
    help: {
      low: '의욕은 훈련과 레이스에 영향을 줘요. 외출은 체력보다 의욕을 올리는 데 무게를 둬요',
      energy: '외출은 다 쓰지 못하고 육성이 끝나기 쉬워요. 몇 번 남았는지는 읽지 못해요',
      refill: '일반 외출이 아니라 사타케 메이와의 외출이에요',
      save: '훈련하면 다음 특훈권이 나와 지금 것이 버려져요. 일반 외출은 발전 Pt가 오르지 않아요',
    },
    /** 덱에 다음 턴의 특기율을 올리는 외출이 남음 */
    energySpecialty: (e: number) => `체력 ${e}%예요. 터커 외출이면 다음 턴 특기율도 올라요`,
    /** 남은 외출마다 오르는 양이 다르면 수를 적지 않는다 */
    specialty: (up: number | null) =>
      `터커와 외출하면 다음 턴에 서포트의 특기율이 ${up == null ? '' : `${up} `}올라 자기 훈련에 더 잘 모여요`,
    /** 무인도의 터커 외출에서 고를 것 */
    tucker: {
      book: "터커와의 외출이면 '책'이 발전 Pt를 80 올려요",
      photo:
        "터커와의 외출이면 '사진집'을 고르세요. '책'은 발전 Pt가 80 올라 특훈권이 버려질 수 있어요",
    },
  },
  race: {
    title: '레이스',
    /** 가장 앞의 레이스 */
    named: (name: string) => `레이스: ${name}`,
    terrain: { turf: '잔디', dirt: '더트' },
    distance: { short: '단거리', mile: '마일', middle: '중거리', long: '장거리' },
    fans: (left: number | null) =>
      left == null ? '목표의 팬 수가 모자라요' : `목표까지 팬 ${n(left)}명 모자라요`,
    fit: (terrain: string, distance: string) => `${terrain}·${distance} 적성이 맞아요`,
    last: '맞는 레이스는 이번 턴뿐이에요',
    /** 레이스가 훈련보다 먼저인 시나리오 */
    first: '우정 훈련 2명이 안 되면 레이스로 성적 Pt를 모아요',
    /** 특훈권: sure = 버려짐, if = 있는지 아직 모름, may = 레이스의 발전 Pt를 모름 */
    ticketHelp: {
      sure: '레이스로 다음 섬 특훈권이 나오는데 한 장만 가질 수 있어 지금 것이 사라져요. 먼저 쓰려면 섬 특훈을 하세요',
      if: '레이스로 다음 섬 특훈권이 나와요. 한 장만 가질 수 있어, 이미 있으면 지금 것이 사라져요',
      may: '레이스도 발전 Pt가 올라 지금 특훈권이 버려질 수 있어요',
    },
    entry: '출주표에 넣은 레이스예요',
    entryNamed: (name: string) => `${name}. 출주표에 넣은 레이스예요`,
    /** 출주표의 레이스에 팬 수가 모자란 것이 확실함 */
    entryShort: '출주표의 레이스에 팬이 모자랄 수 있어요',
    entryShortNamed: (name: string) => `${name}. 팬이 모자랄 수 있어요`,
    /** 이유의 첫 문장 뒤에 붙는다 */
    ticketShort: {
      sure: '특훈권이 버려져요',
      if: '특훈권이 있으면 버려져요',
      may: '특훈권이 버려질 수 있어요',
    },
    entryNeeds: (fans: number) => `나가려면 팬 ${n(fans)}명이 필요해요`,
    /** 지금 팬 수를 모를 때 이유 뒤에 붙는다 */
    needs: (fans: number) => `팬 ${n(fans)}명 필요`,
    /** 이유에 다른 팬 수가 있을 때 */
    needsEntry: (fans: number) => `출전은 ${n(fans)}명부터`,
    needsHelp: '지금 팬 수를 몰라 필요한 수를 적었어요',
    lowEnergy: (e: number) => `체력이 ${e}%로 낮아요`,
    entryStreak: '앞 턴에도 출주표가 있어요. 이어 나가면 의욕이나 스탯이 떨어질 수 있어요',
    entryHelp: (cost: number | null) => `출전 조건은 팬 수만 봐요. ${raceCost(cost)}`,
    points: '스킬을 살 Pt가 모자라요. 레이스로도 Pt를 모을 수 있어요',
    /** 필요한 팬 수나 특훈권을 붙일 때의 짧은 말 */
    short: {
      first: '우정 훈련이 적으면 레이스가 먼저예요',
      points: '스킬을 살 Pt가 모자라요',
      recover: '평가회가 체력을 채워 줘요',
      gimmick: '공략이 권하는 때예요',
    },
    weak: '눌러 본 훈련에 우정·핵심 힌트가 없어요',
    recover: (e: number) => `턴이 끝나면 평가회가 체력을 ${e} 회복해 줘요`,
    light: '눌러 본 훈련에 우정과 스킬 Pt가 적어요',
    /** 팬 수 기준의 턴 */
    until: { 51: '시니어 2월 전반', 55: '시니어 4월 전반', 72: '시니어 12월 후반' } as Record<
      number,
      string
    >,
    milestone: (until: string, fans: number) => `${until}까지 팬 ${man(fans)}이 필요해요`,
    milestoneHelp: '고유 스킬 레벨이 오르는 팬 수예요. 이미 채웠는지는 화면에서 읽지 못해요',
    help: (names: string, cost: number | null) =>
      `기본 적성이 A 이상인 레이스: ${names}. 출전 조건은 팬 수만 봐요. ${raceCost(cost)}`,
    streak:
      '레이스를 이어 나가면 의욕이나 스탯이 떨어지거나 피부 트러블이 생길 수 있어요. 몇 번째인지는 몰라요',
    inRow: (times: number) =>
      `바로 앞까지 적어도 ${times}번 이어 나갔어요. 더 이어 나가면 의욕이나 스탯이 떨어지거나 피부 트러블이 생길 수 있어요`,
  },
  special: {
    title: '섬 특훈',
    friendship: (n: number) => `우정 훈련 ${n}명이에요. 섬 특훈은 우정이 많을수록 좋아요`,
    expiring: '다음 특훈권이 곧 나와요. 그 전에 쓰지 않으면 버려져요',
    /** 다음 턴의 목표 레이스로 버려짐. training = 이번에 훈련하면 */
    race: {
      any: '다음 턴이 레이스예요. 지금 안 쓰면 특훈권이 버려져요',
      training: '지금 훈련하면 다음 턴 레이스로 특훈권이 버려져요',
    },
    /** 데뷔 전에 이번 훈련으로 버려질 때 */
    builds: '서포트의 우정이 오르고 특훈권도 안 버려져요',
    opens: '특훈하면 우정 훈련이 열리는 서포트가 있어요',
    final: '파이널즈 전에 쓸 수 있는 마지막 턴이에요. 지금 쓰세요',
    leftover: (n: number) => `우정 훈련 ${n}명이에요. 남은 특훈권은 12월까지 쓰세요`,
    camp: '클래식 합숙이 시작되면 특훈권이 사라져요. 지금 쓰세요',
    spare: (n: number) => `우정 훈련 ${n}명이에요. 특훈권은 아껴 둬도 돼요`,
    help: '섬 특훈은 실패하지 않고 체력도 쓰지 않아요. 특훈권은 시니어 6월 평가회까지 한 장만 가질 수 있어요',
    hint: '힌트 표시가 떴어요',
  },
  /** 육성 메인의 [양호실]이 켜짐. 어떤 상태 이상인지는 말하지 않는다 */
  infirmary: {
    title: '양호실',
    lit: '켜져 있어 상태 이상을 고칠 수 있어요',
    help: '공략은 되도록 빨리 고치라고 하지만 두어도 되는 것도 있어요. 어떤 상태 이상인지는 읽지 못해요',
  },
  press: {
    title: (stats: string) => `${stats} 눌러 보기`,
    /** 추천 옆에 붙는다 */
    more: (stat: string) => `${stat}도 눌러 보기`,
    moreHelp: (stat: string) => `${stat} 훈련의 서포트와 상승량을 보면 추천이 바뀔 수 있어요`,
    again: (stats: string) => `${stats} 다시 눌러 보기`,
    reread: '실패율을 못 읽었어요. 다시 눌러 확인해 보세요',
    rereadHelp:
      '실패율에 따라 추천이 바뀔 수 있어요. 버블이나 패널이 실패율을 가리지 않는지 봐 주세요',
    friendship: '무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요',
    hint: (names: string) => `힌트 표시가 떴어요. 남은 핵심: ${names}`,
    /** 인자작 */
    anyHint: (names: string) => `힌트 표시가 떴어요. 못 받은 힌트: ${names}`,
  },
  training: {
    friendship: (c: number | null) => (c != null && c > 1 ? `우정 훈련 ${c}명` : '우정 훈련'),
    bond: (c: number, more: boolean) => `우정 쌓을 서포트 ${c}명${more ? ' 이상' : ''}`,
    plan: (turns: number) => (turns ? `평가회까지 ${turns}턴` : '이번 턴 뒤 평가회'),
    fail: (rate: number | null) => (rate == null ? '실패율 모름' : `실패 ${rate}%`),
    /** 실패율로 문장을 맺는다 */
    failEnd: (rate: number | null) => (rate == null ? '실패율을 못 읽었어요' : `실패 ${rate}%예요`),
    /** 데뷔 전: 특훈권이 아직 버려지지 않는 훈련의 이유 뒤에 붙는다 */
    later: '섬 특훈은 다음 턴에 써도 돼요',
    /** 우정이 1명뿐인 훈련(stat)보다 먼저 둠 */
    over: (stat: string, by: number) => `우정 1명인 ${stat}보다 스탯이 ${by} 더 올라요`,
    overShort: (by: number) => `스탯 ${by} 더 오름`,
    hinted: '힌트 표시',
    /** 지금 가진 특훈권이 이 훈련으로 버려짐 */
    ticket: '하면 특훈권이 버려져요',
    /** 다음 턴의 목표 레이스까지 하면 버려짐 */
    ticketRace: '다음 레이스로 특훈권이 버려져요',
    ticketRaceHelp:
      '목표 레이스는 발전 Pt가 60쯤 올라 다음 섬 특훈권이 나와요. 한 장만 가질 수 있고 레이스 날에는 못 써서 지금 것이 사라져요',
    ticketHelp:
      '훈련하면 다음 섬 특훈권이 나오는데 한 장만 가질 수 있어 지금 것이 사라져요. 먼저 쓰려면 섬 특훈을 하세요',
    anyStat: '스탯',
    /** 이유가 채우는 양뿐인데 실패할 수 있음 */
    fillBut: (sum: number) => `모자란 스탯을 ${sum}만큼 채우지만`,
    skillPtBut: (pt: number) => `스킬 Pt를 ${pt} 받지만`,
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
      /** 인자작 */
      anyHint: (names: string) => `못 받은 힌트 ${names}`,
      mostSkillPt: '스킬 Pt가 가장 많아요',
      /** 채울 스탯도 다른 이유도 없고 Pt가 모자람 */
      mostSkillPtShort: '스킬 Pt가 가장 많아요. 스킬을 살 Pt가 모자라요',
      skillPt: (pt: number) => `스킬 Pt를 ${pt} 받아요`,
    },
    /** 대안: 추천보다 실패율이 낮음. 그 값을 적는다 */
    lowerFail: (rate: number) => `실패율은 ${rate}%로 더 낮지만`,
    /** 대안: 추천보다 나은 점 */
    better: {
      plan: () => '건설 계획을 채우지만',
      friendship: (d: number | null) =>
        d == null ? '우정 훈련이지만' : `우정 서포트가 ${d}명 더 있지만`,
      bond: (d: number | null) =>
        d == null ? '우정 쌓을 서포트가 있지만' : `우정 쌓을 서포트가 ${d}명 많지만`,
      hint: () => '핵심 힌트를 받을 수도 있지만',
      anyHint: '못 받은 힌트를 받을 수도 있지만',
      fill: (d: number | null) => `모자란 스탯을 ${d} 더 채우지만`,
      skillPt: (d: number | null) => `스킬 Pt가 ${d} 많지만`,
    },
    /** 대안: 추천보다 못한 점 */
    worse: {
      plan: '건설 계획은 못 채워요',
      friendship: '우정 훈련 서포트가 적어요',
      bond: '쌓을 우정이 적어요',
      hint: '이 훈련에는 핵심 힌트가 없어요',
      anyHint: '이 훈련에는 받을 힌트가 없어요',
      fill: '모자란 스탯은 덜 채워요',
      skillPt: '스킬 Pt가 적어요',
    },
    help: {
      scope: '이번 턴에 눌러 본 훈련만 견줘요',
      camp: (max: number) => `합숙 마지막 턴의 우정 훈련은 실패율 ${max}%까지 감수할 만하다고 봐요`,
      fail: (max: number) => `실패율 ${max}%까지는 눌러 볼 만하다는 공략을 따라요`,
      points: (gap: number, coming: number) =>
        `힌트를 받은 스킬을 모두 사려면 스킬 Pt가 적어도 ${n(gap)} 모자라요. ${coming ? `정해진 이벤트로 들어올 ${n(coming)}까지 셌어요. 레이스에 쓸 스킬은 기다리지 말고 사세요. ` : ''}힌트를 못 받은 스킬은 넣지 않았어요`,
      over: '우정이 1명뿐이면 스탯과 스킬 Pt가 훨씬 많이 오르는 훈련이 나을 때가 많아요',
      friendship: '무지개 테두리가 뜬 훈련이에요. 우정 훈련은 스탯이 더 많이 올라요',
      bond: '클래식 6월까지는 게이지가 주황색이 아닌 서포트가 2명 이상 있는 훈련으로 우정을 쌓아요',
      hint: (names: string) =>
        `!는 힌트를 줄 수 있다는 표시예요. 어느 스킬이 나올지는 알 수 없어요. 남은 핵심: ${names}`,
      anyHint: (names: string) =>
        `!는 힌트를 줄 수 있다는 표시예요. 어느 스킬이 나올지는 알 수 없어요. 못 받은 힌트: ${names}`,
    },
  },
  statGap: {
    title: (stat: string) => `${subject(stat)} 가장 모자라요`,
    reason: (gap: number) => `${n(gap)} 남았어요`,
    next: (stat: string) => `. 다음은 ${stat}`,
    help: (target: number, coming: number, cap?: number) =>
      `공략의 목표(${n(target)})와 견줬어요. 육성이 끝날 때의 값이에요${coming ? `. 평가회처럼 정해진 이벤트로 들어올 ${n(coming)} 이상은 뺐어요` : ''}${cap == null ? '' : `. 스탯의 상한이 ${n(cap)}이라 거기까지만 셌어요`}`,
  },
  buySkills: {
    title: '스킬 구입 확인',
    /** 버블의 행 */
    row: '살 수 있는 스킬',
    /** 파이널즈: 추천보다 위 */
    ending: '살 수 있는 스킬이 남았어요',
    count: (n: number, early: boolean) => (early ? '먼저 배우기' : `${n}개`),
    reason: (names: string, pt: number) => `${n(pt)} Pt로 ${names}`,
    help: '힌트를 받은 핵심 스킬 가운데 지금 Pt로 살 수 있는 것이에요',
    /** 배운 스킬의 수만큼 강해지는 카드가 덱에 있을 때 */
    early: (names: string) => `먼저 배우기: ${names}`,
    earlyReason: (
      { skill, bonus }: SupportSkillBonus,
      card: string,
      /** 배운 그 종류의 스킬. 모르면 빈 글자 */
      learned: string,
    ) =>
      `${BONUS_SKILL[skill]} 스킬이에요. ${card}의 ${BONUS_KIND[bonus.kind]} +${bonus.perSkill}${bonus.kind === 'training' ? '%' : ''}${learned && ` (${learned})`}`,
    learned: (count: number, more: boolean, max: number) =>
      more ? `${count}개 이상` : `${count}/${max}`,
    earlyHelp:
      '어차피 살 스킬이면 먼저 배울수록 남은 훈련에서 이득이에요. 힌트 Lv이 더 오르면 싸질 수 있어요',
    all: (names: string, pt: number) => `지금 ${n(pt)} Pt로 살 수 있는 핵심 스킬: ${names}`,
    card: ({ skill, maxSkills, bonus }: SupportSkillBonus, card: string) =>
      `${card}: 배운 ${BONUS_SKILL[skill]} 스킬 ${maxSkills}개까지 하나마다 ${BONUS_KIND[bonus.kind]}가 올라요`,
    counted: '배운 스킬의 수는 화면에서 읽은 것만 센 거예요',
    unsure: '고유·진화 스킬처럼 카드가 세는지 모르는 스킬은 뺐어요',
    endingHelp: '파이널즈예요. 힌트를 받은 핵심 스킬을 살 Pt가 남아 있어요',
  },
  keyEvents: {
    title: (card: string) => `${card} 이벤트가 남았어요`,
    help: '남은 이벤트에서 얻을 수 있는 핵심 스킬이에요. 선택지에 따라 달라요',
  },
  /** 이번 턴의 기믹(공략)이 권하는 행동 */
  gimmick: {
    reason: (name: string) => `공략이 권하는 때예요: ${name}`,
    fail: (failEnd: string) => `공략이 권하지만 ${failEnd}`,
    help: (name: string) => `시나리오 공략: ${name}`,
  },
  /** 추천의 ⓘ에 붙는다 */
  factorRun: '인자작이라 목표 스탯 대신 못 받은 힌트를 먼저 봐요',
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
      uaf: '휴식·외출·레이스 다음 턴은 종목 레벨이 더 오르고, 지능 훈련도 체력을 써요(일본 서버 기준)',
      daihoshoku: '고유 스킬의 팬 수 기준만 반영했어요. 요리 Pt는 화면에서 읽지 못해요',
      mecha: '고유 스킬의 팬 수 기준만 반영했어요. 메카 기어와 게이지는 화면에서 읽지 못해요',
      legends: '고유 스킬은 팬 수가 아니라 연말 레이스에서 이겨야 올라요(일본 서버 기준)',
      mujinto:
        '주니어까지는 우정 쌓기를 먼저 봐요. 섬 특훈은 우정 훈련이 3명 이상일 때나 클래식 합숙 전에 써요. 시니어 합숙 전에는 한 장 남겨요. 눌러 본 훈련이 약하면 레이스도 좋아요. 특훈권이 몇 장인지는 읽지 못해요',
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
    gains: (list: readonly string[]) => `발전 Pt ${list.join(', ')}`,
    /** 지금 남은 양이 훈련마다 같을 때: 한 번만 적는다 */
    left: (goal: 'ticket' | 'plan', pt: number, list: readonly string[]) =>
      `${goal === 'ticket' ? '특훈권까지' : '완성까지'} 발전 Pt ${n(pt)}: ${list.join(', ')}`,
    done: '건설 계획 달성',
    /** 평가회 턴(0)은 그 턴의 행동을 마친 뒤에 평가한다 */
    evalTurns: (t: number) => (t ? `평가회까지 ${t}턴` : '이번 턴 뒤 평가회'),
    fills: (stats: string) => `건설 계획을 이번에 채우는 훈련: ${stats}`,
    pace: {
      short: '눌러 본 훈련으로는 남은 턴 안에 건설 계획을 채우기 어려움',
      exact: '남은 턴을 모두 훈련해야 건설 계획을 채움',
      ticket: '첫 섬 특훈권까지만 해도 남은 턴을 모두 훈련해야 함',
    },
    help: '눌러 본 훈련 가운데 발전 Pt가 가장 많이 오르는 양으로 남은 턴을 따졌어요',
  },
  compare: {
    title: '눌러 본 훈련',
    /** 버블의 행 */
    row: '눌러 본 훈련 비교',
    most: (names: readonly string[]) => subject(names.join(', ')),
    mostReason: '모자란 스탯을 가장 많이 채워요',
    training: '훈련',
    fill: '목표',
    skillPt: 'Pt',
    fail: '실패',
    special: '섬 특훈',
    specialUnseen: '눌러 보면 나와요',
    /** 섬 특훈도 눌러 봤으면 훈련끼리의 말이라고 밝힌다 */
    mostTraining: '훈련 가운데 모자란 스탯을 가장 많이 채워요',
    noFail: '실패율 없음',
    unseen: '안 봄',
    unread: '못 읽음',
    help: '이번 턴에 눌러 본 훈련만 견줘요. 줄어드는 체력은 보지 않아요. Pt는 스킬 Pt예요',
    specialHelp: '섬 특훈은 실패율이 화면에 없어요',
    marksHelp:
      '이름 옆은 우정 훈련, 우정을 쌓을 서포트 수(클래식 6월까지), !(힌트)예요. 가려져서 못 읽은 것은 ?예요',
    friendship: '우정',
    bondUnknown: '우정 모름',
    friendshipUnknown: '우정 훈련인지 모름',
    hint: '힌트',
    /** 줄을 그은 칸의 뜻: ⓘ와, 화면 낭독기가 칸마다 읽는 말 */
    cappedHelp: '줄을 그은 수는 스탯이 상한에 닿아 다 오르지 않아요',
    capped: '상한에 걸림',
    fillHelp: '목표 칸은 공략의 목표에 모자란 스탯을 채우는 양이에요',
  },
  more: (first: string, rest: number) => (rest > 0 ? `${first} 외 ${rest}개` : first),
} as const;
