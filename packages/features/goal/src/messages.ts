/**
 * 목표 화면 문구(docs/05 6장): 버튼은 동사 2~5자, 라벨은 명사, 메시지는 한 줄,
 * 가운뎃점 나열·화살표 금지, 값이 들어가는 문구는 함수.
 */
import { conditionKeyLabel, hasConditionLabel } from '@uma/domain/skills';
import type {
  GoalTarget,
  GradeReason,
  SkillCategory,
  SkillGrade,
  StatKeyName,
} from '@uma/schema/goal';
import type { CompetitionDay } from './model.ts';

/** 마지막 글자에 받침이 있는지(`선행으로`, `도주로`) */
const hasFinal = (word: string) => (word.charCodeAt(word.length - 1) - 0xac00) % 28 !== 0;
/** 2027-01-11 → `1월 11일` */
const monthDay = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
const n1 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

/**
 * 레이스 중 조건의 이름 셋까지: "(순위 비율, 추월 중 등)". 스킬 도감과 같은 이름을 쓰고 단위 괄호는 뺀다.
 * 이름이 없는 키는 원문을 보이지 않고 "등"으로만 알린다. 적을 이름이 없으면 빈 문자열
 */
function conditionNames(keys: readonly string[]): string {
  const real = keys.filter((k) => k !== 'always');
  const names = [
    ...new Set(
      real.filter(hasConditionLabel).map((k) => conditionKeyLabel(k).replace(/\(.*\)$/, '')),
    ),
  ];
  if (names.length === 0) return '';
  const more = names.length > 3 || real.some((k) => !hasConditionLabel(k));
  return `(${names.slice(0, 3).join(', ')}${more ? ' 등' : ''})`;
}

export const m = {
  title: '목표',
  none: '아직 목표가 없어요,\n나갈 대회부터 정해요',
  createFirst: '새 목표 정하기',
  waysLabel: '더 할 일',
  noneHint: '대회나 레이스를 고르면 스킬 우선순위와 균형 규칙이 만들어져요',
  create: '새 목표',
  fromGuide: '공략에서 시작',
  fromGuideNote: '공략을 골라 그 조건으로 목표를 만들어요',
  edit: '수정',
  remove: '삭제',
  removeConfirm: (name: string) => `'${name}' 목표를 삭제할까요?`,
  /** 목표가 둘 이상일 때의 삭제 창 제목 */
  removeMany: '삭제할 목표',
  removeCount: (n: number) => `${n}개 삭제`,
  selectAll: '모두 선택',
  current: '지금 목표',
  removed: (names: readonly string[]) =>
    names.length === 1 ? `'${names[0]}' 목표를 삭제했어요` : `목표 ${names.length}개를 삭제했어요`,
  undo: '되돌리기',
  saved: '목표를 저장했어요',
  loadFailed: '목표 데이터를 불러오지 못했어요',
  computeFailed: '목표를 계산하지 못했어요. 다시 시도하거나 목표를 수정해 보세요',
  retry: '다시 시도',
  evicted: (name: string, max: number) =>
    `목표는 ${max}개까지라 가장 오래 안 고친 '${name}'를 지웠어요`,
  saveFailed: '저장하지 못했어요',
  list: '목표 목록',
  header: {
    none: '목표 정하기',
    switchLabel: '목표 바꾸기',
    manage: '목표 관리',
  },
  command: {
    group: '목표',
    switchTo: (name: string) => `목표 바꾸기: ${name}`,
    create: '새 목표 만들기',
  },
  runner: {
    label: '육성할 우마무스메',
    help: '고르면 그 카드의 고유 스킬을 얻을 수 있는 스킬로 보고, 그 주자의 공략을 먼저 써요',
    none: '미정',
    clear: '비우기',
    search: '우마무스메 검색',
    placeholder: '이름 또는 의상',
    owned: '보유',
    notOwned: '미보유',
    empty: '찾는 우마무스메가 없어요',
    suggest: '보유 중 추천',
    suggestHelp: (r: {
      ground: string;
      distance: string;
      style: string;
      stars: number | null;
      guide: boolean;
    }) =>
      [
        `마장 ${r.ground}, 거리 ${r.distance}, 각질 ${r.style}.`,
        r.stars == null
          ? '인자로 A까지 올릴 수 없는 적성이 있어요.'
          : r.stars === 0
            ? '모두 A 이상이에요.'
            : `A까지 적인자 ${r.stars}★가 필요해요.`,
        r.guide ? '목표 공략의 주자예요.' : '',
      ]
        .filter(Boolean)
        .join(' '),
  },
  editor: {
    titleNew: '새 목표',
    titleEdit: '목표 수정',
    name: '이름',
    kind: '대상',
    kinds: { competition: '대회', race: '레이스', custom: '직접 입력' },
    competition: '대회',
    track: '경기장',
    course: '코스',
    race: '레이스',
    raceHelp: '고르면 그 레이스의 코스와 계절을 채워요. 코스를 직접 바꾸면 고른 레이스는 풀려요',
    raceSearch: '레이스 검색',
    racePlaceholder: '레이스 이름',
    raceEmpty: '찾는 레이스가 없어요',
    raceInfo: (r: {
      grade: string;
      track: string;
      ground: string;
      distance: number;
      offSchedule: boolean;
    }) => `${r.grade} ${r.track} ${r.ground} ${r.distance}m${r.offSchedule ? ', 일정 밖' : ''}`,
    pace: '각질',
    valuator: '가치 기준',
    valuators: { auto: '실측값 우선', heuristic: '추정만' },
    valuatorHelp:
      '실측 마신차(일본판 계산 도구로 잰 값)가 있는 코스는 그 값을, 없으면 효과와 발동 구간으로 추정해요',
    ground: '마장',
    distance: '거리(m)',
    trackId: '경기장 ID',
    turn: '회전',
    season: '계절',
    weather: '날씨',
    condition: '마장 상태',
    banned: '금지 스킬(줄마다 이름)',
    unknown: '미확인',
    save: '저장하기',
    close: '닫기',
    defaultName: (race: string, pace: string) => `${race} ${pace}`,
  },
  /** 새 목표를 만드는 단계: 한 번에 하나씩 묻는다(T30) */
  steps: {
    title: {
      pick: '어느 대회를 준비할까요?',
      pace: '어떤 각질로 달릴까요?',
      runner: '누구를 육성할까요?',
    },
    detailTitle: {
      competition: '어느 대회를 준비할까요?',
      race: '어느 레이스를 준비할까요?',
      custom: '어떤 조건에서 달릴까요?',
    } satisfies Record<GoalTarget['kind'], string>,
    progress: (n: number, of: number) => `${of}단계 중 ${n}단계`,
    chooseTarget: {
      competition: '이 대회로 정하기',
      race: '이 레이스로 정하기',
      custom: '이 조건으로 정하기',
    } satisfies Record<GoalTarget['kind'], string>,
    choosePace: (pace: string) => `${pace}${hasFinal(pace) ? '으로' : '로'} 정하기`,
    create: '이 목표로 정하기',
    prev: '이전',
    others: '다른 대회',
    otherWays: '다른 방법으로 정하기',
    ways: {
      competition: '지난 대회까지 모두 보기',
      race: '레이스로 정하기',
      custom: '조건 직접 입력하기',
    } satisfies Record<GoalTarget['kind'], string>,
    day: (d: CompetitionDay) =>
      d.kind === 'ended' ? '끝난 대회' : `${monthDay(d.date)}${d.kind === 'until' ? '까지' : ''}`,
    runnerNote: '아직 모르면 비워 두고 나중에 골라도 돼요',
    more: '이름과 가치 기준',
  },
  summary: {
    estimated: '예상',
    ended: '종료',
    debuffBan: '디버프 금지',
    banned: (n: number) => `금지 스킬 ${n.toLocaleString('ko-KR')}개`,
    bannedList: '금지 스킬 목록',
    guide: '공략 기준',
    guidePick: '목표에 쓸 공략',
    guideHelp: (n: number, accel: number | null, stamina: number | null) =>
      [
        `목표 공략의 우선순위 ${n}개를 핵심으로 써요. 나머지는 계산 가치 순으로 뒤에 붙어요.`,
        accel != null ? `종반 가속은 ${accel}개 이상을 기준으로 해요.` : '',
        stamina != null
          ? `필요 회복은 공략 스태미나 ${stamina.toLocaleString('ko-KR')} 기준이에요.`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    courseEstimated: '코스 추정',
    courseEstimatedHelp: '이 코스의 형상 데이터가 없어 거리 비율로 구간을 나눴어요',
    spurt: '종반',
    /** 코스 레일 깃발. '온존 판정'은 폰 폭에서 종반 깃발과 겹쳐 숨는다 */
    conserve: '온존',
    finalCorner: '마지막 코너',
    lastStraight: (len: number) => `마지막 직선 ${len}m`,
    uphill: '오르막',
    downhill: '내리막',
    corner: (n: number) => `${n}코너`,
    straight: '직선',
    rail: (name: string) => `${name} 코스`,
  },
  stats: {
    label: '스탯 비중',
    help: '거리 구분과 각질로 정한 프리셋이에요. 코스 보정 스탯은 조금 더 높여요',
    names: {
      speed: '스피드',
      stamina: '스태미나',
      power: '파워',
      guts: '근성',
      wit: '지능',
    } satisfies Record<StatKeyName, string>,
    recovery: '필요 회복',
    openStamina: '온존 계산 열기',
    openStaminaNote: '스태미나가 끝까지 버티는지 계산해요',
    checkRunner: '주자 점검',
    checkRunnerNote: '키운 우마무스메를 이 목표에 견줘요',
    ruleMin: (pct: number) => `균형 규칙 ${pct}% 이상`,
    recoveryUnit: '%',
    recoveryHelp: (r: {
      start: number;
      end: number;
      spurt: number;
      stamina: number;
      free: number;
      duel: number | null;
      duelCoef: number;
      extreme: boolean;
    }) =>
      [
        `지구력 온존 판정(${r.start}~${r.end}m) 전까지 필요한 회복이에요. 끝까지 스퍼트만 보면 ${r.spurt}%예요.`,
        `스태미나 ${r.stamina.toLocaleString('ko-KR')} 기준이고, ${r.free.toLocaleString('ko-KR')}면 회복 없이 온존을 피해요.`,
        r.extreme
          ? '극한 모드: 여유 없이 게임 판정 그대로예요.'
          : '평소 모드: 판정에 5% 여유를 더 뒀어요.',
        r.duel
          ? `스태미나 ${r.duel.toLocaleString('ko-KR')}을 넘기면 스퍼트 상한이 올라요(스태미나 승부, 거리 계수 ${r.duelCoef}).`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    valuator: '가치 기준',
  },
  skills: {
    top: '핵심 스킬',
    all: '전체 순위',
    search: '스킬 검색',
    count: (n: number) => `${n.toLocaleString('ko-KR')}개`,
    empty: '조건에 맞는 스킬이 없어요',
    noCore: '핵심 스킬이 없어요',
    col: {
      rank: '순위',
      name: '스킬',
      grade: '등급',
      value: '가치',
      zone: '발동 구간',
    },
    gradeFilter: '등급',
    unlocalized: '한국어 미확인 포함',
    lengths: (v: number) => `${n1(v)}마신`,
    unit: '마신',
  },
  grades: {
    required: '필수',
    core: '핵심',
    nice: '있으면 좋음',
    none: '불필요',
  } satisfies Record<SkillGrade, string>,
  categories: {
    speed: '속도',
    acceleration: '가속',
    recovery: '회복',
    position: '포지션',
    stat: '스탯',
    debuff: '방해',
    other: '기타',
  } satisfies Record<SkillCategory, string>,
  basis: {
    label: '근거',
    guide: '공략 우선순위',
    measured: '실측 마신차',
    estimated: '효과·구간 추정',
    none: '값 없음',
  },
  why: {
    title: '왜 이 등급인가',
    mark: '지정',
    marks: { none: '자동', required: '필수', excluded: '제외' },
    weight: '가중치',
    weightHelp: '가치에 곱해요. 1이 기본이에요',
    zone: '발동 구간',
    zoneNone: '이 코스에서는 발동 구간이 없어요',
    open: (name: string) => `${name} 상세`,
  },
  reasons: (r: GradeReason): string => {
    switch (r.code) {
      case 'required-user':
        return '직접 필수로 지정했어요';
      case 'guide':
        return '대회 추천 스킬이라 핵심 이상으로 봐요';
      case 'excluded':
        return '직접 제외했어요';
      case 'banned':
        return '이 대회의 금지 스킬이에요';
      case 'mismatch':
        return '마장, 거리, 각질 등 대회 조건이 맞지 않아요';
      case 'penalty':
        return '자기에게 불리한 효과만 있어요';
      case 'debuff':
        return '다른 주자를 방해하는 스킬이에요';
      case 'no-zone':
        return '이 코스에는 발동할 구간이 없어요';
      case 'unique':
        return '본체 고유 스킬이라 그 카드로 육성할 때만 얻어요';
      case 'runner':
        return '육성할 우마무스메의 고유 스킬이에요';
      case 'runner-trigger': {
        const names = r.kinds.map((k) => (k === 'unique' ? '고유' : '진화')).join('와 ');
        return `육성할 우마무스메의 ${names} 스킬이 발동하려면 필요해요`;
      }
      case 'scenario':
        return '시나리오 전용이라 구입이나 인자로 얻을 수 없어요';
      case 'dynamic':
        return `레이스 중에 정해지는 조건이 있어요${conditionNames(r.keys)}`;
      case 'measured':
        return `실측 마신차 ${n1(r.lengths)}마신(일본판 참고값)`;
      case 'estimated':
        return `효과와 발동 구간으로 추정한 ${n1(r.lengths)}마신`;
      case 'recovery': {
        const need =
          r.requiredPct > 0
            ? `회복 ${r.pct}%, 이 목표는 온존 전까지 약 ${r.requiredPct}%가 필요해요`
            : `회복 ${r.pct}%, 이 목표는 회복이 거의 필요 없어요`;
        const when =
          r.timing === 'before'
            ? '온존 판정 전에 발동해요'
            : r.timing === 'after'
              ? '온존 판정 뒤에 발동해 온존은 못 막아요'
              : r.timing === 'inside'
                ? '온존 판정 중에 발동할 수 있어요'
                : '';
        return when ? `${need}. ${when}` : need;
      }
      case 'late-accel':
        return '종반 가속 스킬이에요';
      case 'weight':
        return `가중치 ×${r.weight}`;
      case 'guide-priority':
        return r.source === 'guide'
          ? `공략 우선순위 ${r.of}개 중 ${r.rank}위라 핵심이에요`
          : `공략의 필수·추천 목록 ${r.of}개 중 ${r.rank}번째라 핵심이에요`;
      case 'rank':
        return `적합한 ${r.of.toLocaleString('ko-KR')}개 중 ${r.rank}위`;
    }
  },
  balance: {
    title: '균형 규칙',
    help: '가계도, 덱, 인자 평가, 구입장이 이 규칙으로 한 분야 쏠림을 막아요',
    extreme: '온존 극한 모드',
    extremeHelp:
      '켜면 지구력 온존을 게임 판정 그대로 봐요. 끄면(평소) 5% 여유를 더 둬서 필요 회복이 조금 커져요',
    reset: '기본값으로 되돌리기',
    resetDone: '기본값으로 되돌렸어요',
    preset: '프리셋',
    custom: '직접 고침',
    recovery: '회복(온존 기준)',
    recoveryMin: '최소 회복(%)',
    acceleration: '종반 가속',
    accelerationMin: '최소 개수',
    diminishing: (cat: string) => `${cat} 체감`,
    softCap: '체감 시작 개수',
    decay: '추가 가치 비율',
    aptitude: (t: string) => `${t} 적성`,
    aptitudeTargets: { ground: '마장', distance: '거리', style: '각질' },
    minGrade: '최소 등급',
    grades: { 1: 'G', 2: 'F', 3: 'E', 4: 'D', 5: 'C', 6: 'B', 7: 'A', 8: 'S' } as Record<
      number,
      string
    >,
    enabled: '사용',
  },
  paces: { escape: '대도주', '1': '도주', '2': '선행', '3': '선입', '4': '추입' },
  grounds: { 1: '잔디', 2: '더트' } as Record<number, string>,
  /** 코스 데이터 inout: 2 내, 3 외, 4 외→내 */
  inout: { 2: ' 내', 3: ' 외', 4: ' 외→내' } as Record<number, string>,
  turns: { 1: '우회전', 2: '좌회전', 3: '직선', 4: '직선' } as Record<number, string>,
  seasons: { 1: '봄', 2: '여름', 3: '가을', 4: '겨울', 5: '봄' } as Record<number, string>,
  weathers: { 1: '맑음', 2: '흐림', 3: '비', 4: '눈' } as Record<number, string>,
  conditions: { 1: '양호', 2: '다습', 3: '포화', 4: '불량' } as Record<number, string>,
  distanceTypes: { short: '단거리', mile: '마일', middle: '중거리', long: '장거리' },
};
