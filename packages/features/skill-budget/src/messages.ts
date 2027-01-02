/**
 * 스킬 구입 화면 문구(docs/05 6장): 버튼은 동사 2~5자, 라벨은 명사, 메시지는 한 줄,
 * 가운뎃점 나열·화살표 금지, 값이 들어가는 문구는 함수.
 */
import type {
  BalanceStatus,
  CostStatus,
  ExcludeReason,
  PickReason,
  PlanError,
  SkipReason,
} from '@uma/domain/budget';
import type { SkillGrade } from '@uma/schema/goal';
import type { BackupError, RunnerTrigger } from './model.ts';
import type { BudgetState } from './store.ts';
import type { PointsState } from './sync-model.ts';

const pt = (n: number) => `${n.toLocaleString('ko-KR')} Pt`;
/** 하위 힌트를 몰라 비용이 확실하지 않으면 '1~81 Pt'처럼 범위로 */
const span = (least: number, most: number) =>
  least < most ? `${least.toLocaleString('ko-KR')}~${pt(most)}` : pt(most);

/** '고유', '진화', '고유와 진화' */
const triggerNames = (t: RunnerTrigger) =>
  t.kinds.map((k) => (k === 'unique' ? '고유' : '진화')).join('와 ');

/** 이름이 많으면 앞의 셋만 */
const some = (names: readonly string[]) =>
  names.length > 3 ? `${names.slice(0, 3).join(', ')} 외 ${names.length - 3}개` : names.join(', ');

export const m = {
  title: '스킬 구입',
  loadFailed: '스킬 데이터를 불러오지 못했어요',
  stateFailed: '저장된 계획을 불러오지 못했어요',
  retry: '다시 시도',
  saveFailed: '저장하지 못했어요',
  runChanged: '육성이 바뀌어 저장하지 않았어요',
  /** 제목(docs/05 4장): 지금 Pt로 무엇을 사면 되는지, 아직 말할 수 없으면 다음에 할 일 */
  headline: {
    empty: '구입 화면을 가져오면\n살 스킬을 골라 드려요',
    working: '살 스킬을 고르고 있어요',
    buy: (points: number, n: number) => `${pt(points)}로 스킬 ${n}개를 사면 돼요`,
    spend: (cost: number, left: number) =>
      left > 0 ? `${pt(cost)}를 쓰고 ${pt(left)}가 남아요` : `${pt(cost)}를 모두 써요`,
    check: '읽은 스킬을 확인하면\n살 스킬을 골라 드려요',
    points: '보유 Pt를 적으면\n살 스킬을 골라 드려요',
    pending: '게임에서 스킬 Pt를 읽으면\n살 스킬을 골라 드려요',
    need: (required: number, least = required) =>
      `우선 구매에만 ${span(least, required)}가 필요해요`,
    partial: (n: number, cost: number) => `지금은 그 가운데 ${n}개를 ${pt(cost)}로 살 수 있어요`,
    more: (short: number, least = short) =>
      `${span(least, short)}를 더 모으면\n첫 스킬을 살 수 있어요`,
    none: '지금은 살 스킬이 없어요',
    over: (short: number, least = short) =>
      `우선 구매 스킬을 다 사려면\n${span(least, short)}가 더 필요해요`,
    /** 하위 힌트를 몰라 비싸게 잡은 비용이 있다: 확실한 부족이 아니다 */
    maybeOver: (short: number) =>
      `우선 구매 스킬을 다 사려면\n최대 ${pt(short)}가 더 필요할 수 있어요`,
    unsure: '비용을 모르는 스킬이 있어 더 살 수도 있어요',
    /** 싸게 잡으면 지금 살 수 있는 스킬이 있다 */
    maybe: '하위 스킬의 힌트를 확인하면\n살 수 있는지 알 수 있어요',
    fix: '우선 구매 스킬을\n먼저 고쳐 주세요',
  },
  /** 보유 Pt와 후보가 육성의 어느 값인지(B19) */
  sync: {
    label: '육성 연동',
    points: {
      unlinked: '육성 미연동',
      pending: 'Pt 아직 못 읽음',
      stale: 'Pt 갱신 전 값',
      confirmed: 'Pt 연동됨',
      manual: 'Pt 직접 입력',
    } satisfies Record<PointsState, string>,
    candidates: {
      unread: '후보 못 읽음',
      partial: '후보 일부만 읽음',
      ready: '후보 연동됨',
    } satisfies Record<NonNullable<BudgetState['link']>['candidatesState'], string>,
    at: (turn: number | null, at: Date) =>
      `${turn == null ? '' : `${turn}턴, `}${at.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })}에 읽음`,
    useLinked: (points: number) => `육성 값 ${pt(points)} 쓰기`,
  },
  /** 확인할 스킬을 차례로 연다 */
  check: (n: number) => `스킬 ${n}개 확인하기`,
  settings: {
    title: '할인과 균형 규칙',
    /** 접은 행에 보이는 지금 값 */
    value: (discount: 0 | 4 | 10, balance: boolean) =>
      `할인 ${m.settings.discounts[discount]}${balance ? '' : ', 균형 끔'}`,
    points: '보유 Pt',
    pointsHelp: '육성 화면의 스킬 Pt. 0~20,000',
    discount: '상태 할인',
    discounts: { 0: '없음', 4: '4%', 10: '수완가 10%' } as Record<0 | 4 | 10, string>,
    discountHelp: '힌트 할인에 더해지는 할인. 추가 할인 4%, 수완가 10%',
    balance: '균형 규칙',
    balanceHelp:
      '켜면 목표의 회복량과 종반 가속 개수를 먼저 채운 뒤 남은 Pt로 가치 합이 가장 큰 조합을 골라요',
  },
  goal: {
    noneHint: '지금은 우선 구매 스킬만 골라요. 목표를 정하면 스킬 가치까지 봐요',
    set: '목표 정하기',
    valueHelp:
      '실측 마신차는 이 코스에서 잰 스킬별 마신차예요. 잰 값이 없는 스킬과 다른 코스는 효과로 추정해요',
  },
  result: {
    caption: '추천 구입 목록',
    empty: '추천할 스킬이 없어요',
    emptyNoRows: '후보가 없어요',
    skill: '스킬',
    why: '이유',
    cost: 'Pt',
    value: '가치',
    grade: '등급',
    valueHelp:
      '목표 프로필의 스킬 점수(마신 환산 참고값 × 가중치). 합해도 실제 마신 차이는 아니에요',
  },
  why: {
    required: '우선 구매',
    recovery: '균형: 회복',
    acceleration: '균형: 가속',
    guide: '공략 우선',
    value: '가치',
  } satisfies Record<PickReason, string>,
  /** 목표 주자의 고유·진화가 발동하려면 필요한 스킬(D122) */
  trigger: {
    why: (t: RunnerTrigger) => `우선 구매: ${triggerNames(t)} 발동`,
    detail: (t: RunnerTrigger) =>
      `육성할 우마무스메의 ${triggerNames(t)} 스킬이 발동하려면 필요해요`,
    evolution: '우선 구매: 진화',
    evolutionDetail: (name: string) => `이 스킬을 배워야 '${name}' 진화를 쓸 수 있어요`,
  },
  balance: {
    /** 충족: 짧은 배지. 실제값/필요값을 함께 적는다(폰에서는 title을 볼 수 없다) */
    met: (b: BalanceStatus) =>
      b.kind === 'recovery'
        ? `회복 충족 ${b.actual}% (필요 ${b.required}%)`
        : `종반 가속 충족 ${b.actual}개 (필요 ${b.required}개)`,
    /**
     * 미충족: 줄바꿈되는 알림 줄(내부 수치 없이 할 일만). picked = 추천에 든 그 분야 스킬 수
     */
    short: (kind: 'recovery' | 'acceleration', picked: number) => {
      const what = kind === 'recovery' ? '회복' : '종반 가속';
      return picked > 0
        ? `추천한 ${what} 스킬만으로는 ${what}이 모자라요. ${what} 스킬 후보를 더 넣거나 보유 Pt를 늘려 보세요`
        : `추천에 ${what} 스킬이 없어요. ${what} 스킬 후보를 넣거나 보유 Pt를 늘려 보세요`;
    },
  },

  error: (e: PlanError): string => {
    switch (e.code) {
      case 'invalid-points':
        return '보유 Pt는 0~20,000 사이 정수로 입력해 주세요';
      case 'required-invalid':
        return `우선 구매 스킬 '${e.name}'을 계산할 수 없어요(${m.reasonText(e.reason as ExcludeReason)}). 우선 구매를 풀거나 고쳐 주세요`;
      case 'required-over':
        return e.unsure
          ? `우선 구매 최대 ${pt(e.required)}, 보유 ${pt(e.points)}. 하위 스킬의 힌트를 확인하면 모자라는지 알 수 있어요`
          : `우선 구매 ${span(e.points + e.least, e.required)}, 보유 ${pt(e.points)}. ${span(e.least, e.short)} 부족해요`;
      case 'points-unknown':
        return '보유 Pt를 아직 몰라요';
      case 'required-same-family':
        return '함께 살 수 없는 스킬이 우선 구매로 정해져 있어요. 하나만 남겨 주세요';
      case 'infeasible':
        return '우선 구매 스킬의 총비용이 보유 Pt를 넘어요';
    }
  },
  /** 금색·계승 기본 우선 구매까지는 살 수 없어 풀었다 */
  relaxed: (
    { short, least, unsure }: Extract<PlanError, { code: 'required-over' }>,
    names: readonly string[],
  ) =>
    `${
      unsure
        ? `하위 스킬의 힌트를 몰라 비용이 확실하지 않아요. 최대 ${pt(short)} 모자랄 수 있어 일부를 뺐어요`
        : `레어와 계승까지 다 사려면 ${span(least, short)}가 더 필요해 일부를 뺐어요`
    }${names.length ? `: ${some(names)}` : ''}`,
  /** 우선 구매 가운데 이번에 사지 못하는 것 */
  dropped: (names: readonly string[]) => `이번에 못 사는 우선 구매: ${some(names)}`,
  /** 하위 힌트를 몰라 뺐지만, 확인하면 살 수도 있는 우선 구매 */
  maybe: (names: readonly string[]) =>
    `하위 스킬의 힌트를 확인하면 살 수도 있는 우선 구매: ${some(names)}`,
  limited: '후보가 많아 우선 구매만 골랐어요. 사지 않을 후보를 지우면 모두 계산해요',
  /** 추천에 넣지 않은 까닭 */
  skip: (s: SkipReason, name: (id: string) => string): string => {
    switch (s.code) {
      case 'covered':
        return `${name(s.by)}에 포함`;
      case 'family':
        return `${name(s.by)} 선택`;
      case 'worthless':
        return '지금보다 나아지지 않음';
      case 'short':
        return s.unsure
          ? `하위 힌트 확인 필요, 최대 ${pt(s.short)} 모자람`
          : `${span(s.least, s.short)} 부족`;
      case 'outranked':
        return '다른 조합이 나음';
    }
  },
  /** 자동 우선 구매인데 아직 계산할 수 없어 뺀 스킬(D191) */
  held: (names: readonly string[]) =>
    `우선 구매 스킬이 추천에서 빠져 있어요. 이름과 비용을 확인해 주세요: ${names.join(', ')}`,
  reasons: {
    unresolved: '스킬 선택 필요',
    unreviewed: '확인 필요',
    'no-cost': '비용 확인 필요',
    unsuitable: '조건 불일치',
    'no-goal': '목표 없음',
    'no-value': '가치 없음',
    duplicate: '중복',
    'owned-family-unreviewed': '습득 확인 필요',
    owned: '습득함',
    'owned-upper': '상위나 진화를 습득함',
    excluded: '목표에서 제외함',
    'owned-unvalued': '습득 스킬 가치 없음',
  } satisfies Record<ExcludeReason, string>,
  reasonText: (r: ExcludeReason | string) => (m.reasons as Record<string, string>)[r] ?? String(r),
  grades: {
    required: '필수',
    core: '핵심',
    nice: '있으면 좋음',
    none: '불필요',
  } satisfies Record<SkillGrade, string>,
  cost: {
    unknown: '비용 모름',
    'hint-only': '힌트로 계산',
    match: '화면 비용과 일치',
    'screen-only': '화면 비용으로 계산',
    mismatch: '화면 비용과 다름, 힌트·할인·하위 단계를 확인해 주세요',
  } satisfies Record<CostStatus, string>,
  classes: {
    inherited: '계승 스킬',
    rare: '레어 스킬',
    passive: '패시브 스킬',
    recovery: '회복 스킬',
    normal: '일반 스킬',
  },
  basis: {
    title: '계산 근거',
    goal: (name: string, pace: string) => `목표: ${name}${name.includes(pace) ? '' : `, ${pace}`}`,
    valuator: (measured: boolean) =>
      measured ? '가치: 코스별 실측 마신차(잰 값이 없는 스킬은 추정)' : '가치: 스킬 효과로 추정',
    noGoal: '가치: 목표가 없어 우선 구매 스킬 비용만 확보해요',
    formula: '효율 = 가치 ÷ 총비용. 이미 습득한 같은 계열이 있으면 그 가치를 빼요',
    order: (balance: boolean, guide: boolean) =>
      `고르는 순서: 우선 구매${balance ? ', 균형(회복·종반 가속)' : ''}${guide ? ', 공략 우선순위' : ''}, 가치 합 최대. 같은 계열은 하나만`,
    reference: '마신차는 스킬별 참고값이라 합해도 실제 마신 차이는 아니에요',
    excluded: '계산 제외',
  },
  candidates: {
    title: '전체 후보',
    count: (n: number) => `${n}개`,
    caption: '구입 후보',
    add: '스킬 추가',
    addLabel: '추가할 스킬',
    addPlaceholder: '스킬 이름 검색',
    duplicate: '이미 들어 있는 스킬이에요',
    added: (name: string) => `'${name}' 스킬을 후보에 넣었어요`,
    hint: '힌트',
    excluded: (n: number) => `계산 제외 ${n}개`,
    sources: { photo: '사진', text: '텍스트', manual: '직접', training: '육성' },
    owned: '습득',
    picked: '추천에 포함',
  },
  detail: {
    hintLv: '힌트 Lv',
    hintNone: '모름',
    cost: '총비용',
    costHelp:
      '비우면 힌트 Lv와 상태 할인으로 계산해요. 상위 단계는 아직 사지 않은 하위 단계 비용이 더해져요',
    expected: (n: number | null) => (n == null ? '계산 불가' : `계산 ${pt(n)}`),
    screen: (n: number) => `화면 ${pt(n)}`,
    unsure: (low: number) => `하위 힌트를 몰라요. 적으면 ${pt(low)}까지 줄어요`,
    reviewed: '확인함',
    required: '우선 구매',
    owned: '습득함',
    remove: '삭제',
    removed: '후보에서 지웠어요',
    choose: '스킬 선택',
    chooseLabel: '스킬 이름',
    raw: '인식 원문',
    goal: '목표 기준',
    value: (v: number | null) => (v == null ? '가치 없음' : `가치 ${v.toFixed(2)}`),
    ratio: (v: number | null) => (v == null ? '' : `효율 ${(v * 100).toFixed(2)} / 100 Pt`),
  },
  import: {
    open: '가져오기',
    title: '구입 화면 가져오기',
    photos: '사진 고르기',
    photosHelp: '스킬 구입 화면 캡처. 사진은 기기 안에서만 읽고 저장하지 않아요',
    reading: (i: number, n: number) => `사진 ${i}/${n} 읽는 중`,
    read: '사진 읽기',
    text: '구입 화면 글자',
    textHelp: '인식한 글자를 고치거나 직접 붙여 넣어 주세요. 한 줄에 스킬 이름, 힌트 Lv, 비용',
    parse: '후보 추가',
    added: (n: number) => `후보 ${n}개를 넣었어요. 확인한 스킬부터 계산해요`,
    owned: (n: number) => `획득 완료인 스킬 ${n}개를 습득함으로 표시했어요`,
    conflicts: (n: number) => `${n}개 값이 서로 달라 비웠어요`,
    none: '스킬 이름을 찾지 못했어요. 글자를 고치거나 직접 추가해 주세요',
    failed: '사진을 읽지 못했어요',
  },
  more: '더 보기',
  backup: {
    export: '백업 저장',
    import: '백업 불러오기',
    exported: '백업을 저장했어요',
    restored: '백업을 불러왔어요',
    errors: {
      json: '이 파일은 읽을 수 없어요. 구입장 JSON 백업을 골라 주세요',
      kind: '구입장 백업이 아니에요',
      invalid: '백업 내용이 올바르지 않아요',
      'unknown-skill': '모르는 스킬이 들어 있어요. 앱을 업데이트한 뒤 다시 불러와 주세요',
    } satisfies Record<BackupError, string>,
  },
  reset: '초기화',
  resetConfirm: '후보와 보유 Pt를 비울까요? 할인과 균형 설정은 그대로 둬요',
  resetDone: '후보와 보유 Pt를 비웠어요',
  /** 이어진 육성이 있으면 읽은 값은 다시 들어온다 */
  resetLinked: '육성에서 읽은 Pt와 후보는 다시 들어와요',
  paces: { escape: '대도주', '1': '도주', '2': '선행', '3': '선입', '4': '추입' } as Record<
    string,
    string
  >,
  close: '닫기',
  command: {
    group: '스킬 구입',
    open: '스킬 구입 열기',
  },
};
