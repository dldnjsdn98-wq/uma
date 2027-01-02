/** 가계도 화면 문구(docs/05 6장: 버튼은 동사, 라벨은 명사, 메시지는 한 줄) */
import { INHERIT_ONLY_LABEL } from '@uma/domain/factors';
import { APTITUDE_NAMES, GRADE_LABELS, type AptitudeKey } from '@uma/domain/grades';
import type { LineageFailure, PositionMode, TreeWarning } from '@uma/domain/lineage';
import type { RecommendReason } from '@uma/domain/lineage';

export const n0 = (v: number) => Math.round(v).toLocaleString('ko-KR');
/** 기본 상성 산식 출처(ウマ娘.tools 공지) */
export const AFFINITY_FORMULA_URL = 'https://xn--gck1f423k.xn--1bvt37a.tools/announcements/4';
const sec = (ms: number) => `${(ms / 1000).toFixed(1)}초`;
export const apt = (k: AptitudeKey) => APTITUDE_NAMES[k];
export const grade = (g: number) => GRADE_LABELS[g] ?? '?';

const GEN = ['최종 주자', '부모', '조부모', '증조부', '현조부'] as const;

export const m = {
  title: '가계도',
  loading: '불러오는 중',
  loadFailed: '데이터를 불러오지 못했어요',
  retry: '다시 시도',
  saveFailed: '저장하지 못했어요',
  setGoal: '목표 정하기',
  /** 화면의 문장 제목(headline.ts) */
  headline: {
    noRunner: '최종 주자를 정하면 부모를 찾아 드려요',
    start: (runner: string) => `${runner}의 부모를 정할 차례예요`,
    empty: (n: number) => `부모와 조부모 ${n}칸이 비어 있어요`,
    full: (runner: string) => `${runner}의 가계도를 다 채웠어요`,
    searching: '부모와 조부모를 찾고 있어요',
    improving: '더 좋은 부모를 찾고 있어요',
    covered: (targets: number, covered: number) =>
      `목표 스킬 ${targets}개 중 ${covered}개를 이어받을 수 있어요`,
    affinity: (points: number) => `상성 ${n0(points)}점인 부모를 찾았어요`,
    notFound: '조건에 맞는 부모를 찾지 못했어요',
    stopped: '결과가 나오기 전에 멈췄어요',
  },
  pickRunner: '주자 고르기',
  actions: {
    design: '자동 설계',
    cancel: '그만 찾기',
    apply: '반영',
    show: '트리에 표시',
    deck: '덱 짜기',
    deckFor: (name: string) => `${name} 덱 짜기`,
    undo: '되돌리기',
    redo: '다시 실행',
    clear: '비우기',
    image: '그림 저장',
    full: '윗세대 보기',
    recommend: '이 칸 추천',
    pick: '캐릭터 선택',
    removeCard: (name: string) => `${name} 빼기`,
    empty: '비우기',
    move: '이동',
    moveHere: '여기로',
    moveCancel: '이동 취소',
    copyOne: '한 칸 복사',
    copyBranch: '계통 복사',
    swap: '계통 교환',
    rentals: '이력 관리',
    save: '저장',
    load: '불러오기',
    remove: '삭제',
    close: '닫기',
  },
  summary: {
    race: (course: string, output: string) => `${course}, 남길 적인자 ${output} 3★`,
  },
  conditions: '설계 조건',
  /** 행 오른쪽의 값 */
  count: (n: number) => `${n}개`,
  people: (n: number) => `${n}명`,
  preset: '설계 방향',
  presets: { affinity: '상성만', skill: '스킬 우선', balanced: '균형', custom: '직접' },
  presetHelp:
    '합계 = 목표 스킬 확보율×가중치 + 적인자 충족×가중치 − 새로 육성할 개체 수×가중치. 상성은 계승 확률을 올리고 동점일 때 순서를 가려요. 상성만은 현행과 같은 탐색이에요',
  advanced: {
    title: '고급',
    runner: '최종 주자',
    surface: '마장',
    distance: '거리(m)',
    pace: '각질',
    output: '부모·조부모 적인자',
    outputAuto: '자동',
    required: '목표 계승기',
    requiredHelp:
      '부모·조부모 6칸 안에 그 계승기를 가진 의상을 둬요. 부모 고정은 직계 부모(최대 2개)',
    pin: '부모 고정',
    weights: '가중치',
    weight: { affinity: '상성', skill: '스킬', red: '적인자', newTraining: '새 육성' },
    mode: '탐색',
    modes: { precise: '빠른 결과 + 정밀 개선', fast: '빠른 추천만' },
    budget: '정밀 시간',
    budgets: { 15000: '15초', 60000: '1분', 180000: '3분' } as Record<number, string>,
    individuals: '인자 평가 개체 사용',
    inheritOnly: `${INHERIT_ONLY_LABEL} 개체만`,
    individualsHelp: '인자 평가에 등록한 실제 개체(육성 카드가 있는 것)를 부모 후보로 써요',
    rental: '대여 이력 고정',
    rentalNone: '사용 안 함',
    fromGoal: '목표 기준',
  },
  surfaces: { turf: '잔디', dirt: '더트' },
  paces: { escape: '대도주', '1': '도주', '2': '선행', '3': '선입', '4': '추입' } as Record<
    string,
    string
  >,
  search: {
    running: '탐색 중',
    initial: '먼저 찾은 결과예요. 더 찾고 있어요',
    refining: '더 찾고 있어요',
    completed: '정한 범위를 모두 찾아봤어요',
    timeLimit: '정한 시간까지 찾은 결과예요',
    cancelled: '멈추기 전까지 찾은 결과예요',
    fast: '빠르게 찾은 결과예요',
    changed: '조건이 바뀌어 앞의 결과는 쓰지 않았어요',
    none: '찾은 결과가 없어요',
    time: (first: number | null, elapsed: number) =>
      first !== null ? `첫 결과 ${sec(first)}, 경과 ${sec(elapsed)}` : `경과 ${sec(elapsed)}`,
    best: (score: number, gain: number | null) =>
      `최고 ${n0(score)}점${gain ? ` (처음보다 +${n0(gain)})` : ''}`,
    stats: (s: {
      expanded: number;
      validated: number;
      scorePruned: number;
      constraintPruned: number;
    }) =>
      `부분 배치 ${n0(s.expanded)}건, 윗세대 검증 ${n0(s.validated)}회, 상한 제외 ${n0(s.scorePruned)}, 조건 제외 ${n0(s.constraintPruned)}`,
    scopeHelp:
      '부모·조부모 6칸은 빔 40·상위 300개만 윗세대를 검증하고, 증조·현조는 위치마다 40쌍만 봐요. 이 한도 안의 후보안이에요',
    diagnostics: '탈락 사유',
    notProof: '모든 배치가 불가능하다는 뜻은 아니에요',
    runnerUnowned: '최종 주자 의상이 없어요. 육성 전에 확보해 주세요',
  },
  result: {
    rank: (i: number) => `${i + 1}안`,
    total: '합계',
    list: '추천',
    points: (v: number) => `${n0(v)}점`,
    affinity: '상성',
    skill: '스킬 확보율',
    skillHelp:
      '목표 스킬 가치 × 확보 확률(상성 반영)을 도달 가능 상한 대비로 나타내요. 추정치예요(한섭 미검증)',
    skillRaw: (v: number) => `전체 목표 대비 ${Math.round(v)}%`,
    deckSkills: '덱으로 챙길 스킬',
    deckSkillsHelp:
      '후보 부모 중 아무도 줄 수 없는 목표 스킬이에요. 인자작 덱에서 흰인자로 챙겨 주세요',
    red: '적인자',
    newTrainings: '새 육성',
    why: '추천 근거',
    newList: '새로 육성할 개체',
    rentals: '대여',
    skills: '목표 스킬',
    /** 목표 스킬 하나의 확보 확률과 그 스킬을 주는 칸 */
    coverage: (name: string, chance: number, slots: readonly number[]) =>
      `${name} ${Math.round(chance * 100)}%${
        slots.length ? ` (${slots.map((i) => `#${i}`).join(', ')})` : ''
      }`,
    covered: (n: number, all: number) => `${all}개 중 ${n}개`,
    noTrainings: '새로 육성할 개체가 없어요',
    affinityOnly: 'GⅠ 보정 제외',
    individual: '실제 개체',
    /** 안마다 근거 한 줄: 확보 확률이 높은 목표 스킬 2개 + 새 육성 수(목적 함수가 없으면 상성) */
    reason: (skills: readonly string[], fresh: number, affinity: number) =>
      [
        skills.length ? `${skills.join(', ')} 확보` : `상성 ${n0(affinity)}점`,
        fresh ? `새로 육성 ${fresh}명` : '새로 육성 없음',
      ].join(', '),
  },
  zoom: {
    label: '트리 배율',
    out: '축소',
    in: '확대',
    fit: '화면 맞춤',
    percent: (p: number) => `${p}%`,
  },
  tree: {
    label: '가계도 트리',
    tools: '가계도 저장과 그림',
    view: '보기',
    views: { list: '목록', tree: '트리' },
    /** 세로 목록의 묶음 이름 */
    branch: (root: number) => (root ? `부모 ${root} 계통` : GEN[0]),
    score: (base: number, complete: boolean, known: number) =>
      complete ? `기본 상성 ${n0(base)}점` : `미완성 ${known}/7항, 부분 ${n0(base)}점`,
    statusOk: '조건 충족',
    pick: '＋ 선택',
    opaque: '실제 개체 계통',
    moveHint: (i: number) => `#${i} 칸을 옮길 곳을 골라 주세요. Esc를 누르면 그만둬요`,
    moved: (a: number, b: number) => `#${a} 칸을 #${b} 칸으로 옮겼어요`,
    hidden: '실제 개체 아래',
    reset: '처음으로',
    resetHelp: '이 화면을 연 때의 트리와 설정으로 돌아가요. 되돌리기로 다시 올 수 있어요',
    resetDone: '처음 입력으로 돌아갔어요',
    why: '상성 근거',
    term: (slots: readonly number[]) => slots.map((i) => `#${i}`).join(' ↔ '),
    termNone: '미확정',
    formula:
      '7항 = 주자-부모1 + 주자-부모2 + 부모1-부모2 + (주자, 부모, 조부모) 4항. 2인은 함께 속한 관계 그룹 점수 합, 3인은 셋이 모두 속한 그룹 합이에요. GⅠ 보정은 넣지 않아요',
    formulaLink: '산식',
    sourceLink: '관계 데이터',
  },
  gen: (i: number) => GEN[Math.floor(Math.log2(i + 1))] ?? '',
  slotName: (i: number, path: string) =>
    i === 0 ? GEN[0] : `${GEN[Math.floor(Math.log2(i + 1))]} ${path}`,
  modes: {
    auto: '자동',
    exact: '정확 고정',
    branch: '계통 안 교환',
    include: '6칸 안 포함',
  } satisfies Record<PositionMode, string>,
  modeHelp: '자동 설계는 고정만 지키고 자동 칸은 바꿔요',
  status: {
    blocked: '배치 불가',
    prepare: '추가 준비',
    incomplete: '미완성',
    ok: '조건 충족',
    registered: '육성 완료',
  } as Record<string, string>,
  acquisition: {
    'runner-unowned': '미보유',
    rental: '대여',
    'rental-line': '대여 계통',
    train: '직접 육성',
    individual: '실제 개체',
  } as Record<string, string>,
  /** 인자 평가에서 표시한 개체(B12) */
  inheritOnly: INHERIT_ONLY_LABEL,
  owned: '보유',
  unowned: '미보유',
  rentalNeeded: '대여 필요',
  ownedOnly: '보유만',
  node: {
    title: (i: number, name: string) => `#${i} ${name}`,
    mode: '위치 조건',
    factor: '남길 적인자',
    stars: '별',
    lock: '적인자 잠금',
    individual: '실제 개체',
    individualNone: '쓰지 않음',
    individualMarked: (name: string) => `${name} (${INHERIT_ONLY_LABEL})`,
    table: '시작 보정',
    cols: {
      type: '적성',
      base: '기본',
      start: '시작',
      need: '필요',
      applied: '현재',
      short: '부족',
      gene: '유전자',
    },
    geneHelp: '같은 종류 6~11★ 40%, 12★ 이상 100%(참고값, 한섭 미검증)',
    local: (s: number, complete: boolean) =>
      `이 육성의 7칸 상성 ${n0(s)}점${complete ? '' : '(미완성)'}`,
    memo: '메모',
    badge: '배지',
    target: '대상 칸',
    seedAdvice: '준비 안내(필수 조건 아님)',
    correction: '시작 보정',
    correctionNone: '추가 보정 0★',
    unreachable: '도달 불가',
    rentals: '이 육성의 대여',
    rentalsNone: '없음',
    rentalSource: '대여 원본',
    rentalSourceHelp: '등록한 대여 이력이에요. 원본은 바꾸지 않아요',
  },
  recommend: {
    title: (i: number) => `#${i} 한 칸 추천`,
    keep: '다른 칸 유지',
    rebuild: '이 후보로 재설계',
    valid: (n: number) => `추천 ${n}명`,
    invalid: (n: number) => `조건 위반 ${n}명`,
    delta: (d: number) => (d >= 0 ? `+${n0(d)}` : n0(d)),
    impossible: '보정 불가',
    run: '후보 계산',
    stop: '계산 중단',
    progress: (k: number, n: number) => `${k}/${n}명 계산`,
    budget: '계산 시간',
    budgets: { 60000: '1분', 180000: '3분', 600000: '10분', 0: '전체' } as Record<number, string>,
    noResult: '결과 없음',
    local: (r: number) => `#${r} 육성 기준`,
  },
  rental: {
    title: '대여 이력',
    name: '이름',
    position: '사용 위치',
    confirmed: '7개체 이력 확인함',
    rows: [
      '대여 본체',
      '본체 부모 1',
      '본체 부모 2',
      '조부모 1-1',
      '조부모 1-2',
      '조부모 2-1',
      '조부모 2-2',
    ],
    skills: '확인한 스킬(쉼표)',
    add: '새 이력',
    saved: '대여 이력을 저장했어요',
    full: (max: number) => `대여 이력은 ${max}개까지예요. 안 쓰는 이력을 지워 주세요`,
    positions: ['', '부모 1', '부모 2', '조부모 1-1', '조부모 1-2', '조부모 2-1', '조부모 2-2'],
  },
  image: {
    title: '그림 저장',
    scope: '범위',
    scopes: { top: '조부모까지', full: '현조부까지' },
    format: '형식',
    notes: '메모·배지 포함',
    saved: '그림을 저장했어요',
    failed: '그림을 만들지 못했어요',
  },
  slots: {
    title: '저장 슬롯',
    name: '이름',
    empty: '저장한 가계도가 없어요',
    full: (max: number) => `저장은 ${max}개까지예요. 안 쓰는 것을 지워 주세요`,
    saved: '가계도를 저장했어요',
  },
  deckSent: '인자작 덱으로 보냈어요',
  failure: (f: LineageFailure): string => {
    const at = f.index !== undefined ? `#${f.index} ` : '';
    const map: Record<string, string> = {
      'runner-missing': '최종 주자가 목록에 없어요',
      'output-off-race': '대회와 다른 적인자는 부모·조부모에 둘 수 없어요',
      'required-too-many': '목표 계승기는 6개까지예요',
      'required-unknown': `계승 의상을 찾을 수 없는 스킬: ${f.name ?? ''}`,
      'required-unreleased': `출시된 계승 의상이 없어요: ${f.name ?? ''}`,
      'pins-too-many': '부모 고정은 2개까지예요',
      'pin-not-required': '부모 고정 계승기가 목표 계승기 목록에 없어요',
      'required-unplaceable': `목표 계승기를 둘 의상이 없어요: ${f.name ?? ''}`,
      'pin-conflict':
        '부모 고정을 만족하는 부모 쌍이 없어요. 같은 캐릭터·보유·적성을 확인해 주세요',
      'seed-turf': `${at}기반마는 기본 잔디 A 이상이어야 해요`,
      'precise-slot-conflict': '고정 조건과 충돌해요',
      'beam-empty': '고정·대여·목표 계승기·보유 조건을 함께 만족하는 후보가 없어요',
      interrupted: '탐색을 중단했어요',
      'no-feasible': '세대별 적성 보정이 가능한 후보를 찾지 못했어요',
      'search-exhausted': '검사 범위에서 성립 후보가 없어요',
      'search-pending': '아직 성립 후보가 없어요',
      'own-parent-missing': '자기 계통 부모와 조부모 1명 이상은 보유 의상이어야 해요',
      'branch-own-gp': `${at}직접 육성에는 보유 조부모가 1명 이상 필요해요`,
      'stage-two-rentals': '한 육성에서 대여는 1명만 쓸 수 있어요',
      'rental-red-off-race': '대여 이력의 적인자가 대회용 종류가 아니에요',
      'runner-start': '최종 주자의 대회 적성을 시작 A로 맞출 수 없어요. 남길 적인자를 바꿔 보세요',
      'parent-correction': '부모의 클래식 적성과 적인자 A를 증조부로 보정할 수 없어요',
      foundation: `${at}증조·현조 준비가 불가능해요`,
      'check-failed': '세대별 적성 검증 실패',
      'ownership-rental': '같은 육성 단계에서 대여는 1명이에요',
      'ownership-unowned': `${at}미보유 의상은 직접 육성할 수 없어요`,
      'ownership-pair': `${at}육성은 자체 인자 1명 이상 + 대여 최대 1명이에요`,
      'draft-size': '가계도 입력이 잘못됐어요',
      'draft-index': `${at}위치가 잘못됐어요`,
      'draft-instance': `${at}개체가 중복됐어요`,
      'draft-card': `${at}의상을 찾을 수 없어요`,
      'draft-mode-empty': `${at}고정하려면 캐릭터를 먼저 골라 주세요`,
      'draft-mode-slot': `${at}교환·포함은 부모·조부모 6칸만 돼요`,
      'draft-factor': `${at}적인자 잠금값이 잘못됐어요`,
      'lock-conflict': `${at}고정이 서로 충돌해요`,
      'rental-conflict': `${at}고정이 대여 원본과 달라요`,
      'rental-position': '대여 위치가 잘못됐어요',
      'rental-body': '대여 본체를 골라 주세요',
      'rental-card': '대여 이력의 의상을 찾을 수 없어요',
      'rental-factor': '대여 이력의 적인자를 확인해 주세요',
      'rental-duplicate': '대여 이력에 같은 캐릭터 부모 배치가 있어요',
      'move-runner': '최종 주자는 옮길 수 없어요',
      'move-empty': '빈칸은 옮길 수 없어요',
      'move-rental': `${at}대여 계통은 옮길 수 없어요`,
      'move-exact': `${at}정확 고정을 먼저 풀어 주세요`,
      'move-branch': `${at}같은 계통 칸으로만 옮길 수 있어요`,
      'move-include': `${at}부모·조부모 6칸 안에서만 옮길 수 있어요`,
      'swap-nested': '서로 포함되는 계통은 교환할 수 없어요',
      'candidate-locked': '이 칸의 고정을 먼저 풀어 주세요',
      'candidate-rental': '대여 원본 칸은 바꿀 수 없어요',
    };
    return map[f.code] ?? f.code;
  },
  warning: (w: TreeWarning): string => {
    switch (w.code) {
      case 'shortage':
        return `${apt(w.type)} ${w.stars}★ 부족`;
      case 'uncorrectable':
        return `${apt(w.type)} 보정 불가`;
      case 'seed-turf':
        return '기반마 잔디 A 미달';
      case 'off-race-factor':
        return '대회 밖 적인자';
      case 'duplicate-character':
        return '같은 캐릭터 충돌';
      case 'unowned-training':
        return '미보유 의상 육성';
      case 'two-rentals':
        return '부모 둘 다 대여';
      case 'rental-mismatch':
        return '대여 원본과 다름';
      case 'required-missing':
        return `${w.parent ? '부모 고정' : '목표 계승기'} ${w.name} 없음`;
    }
  },
  reason: (r: RecommendReason): string =>
    r.code === 'warning'
      ? `#${r.index} ${m.warning(r.warning)}`
      : r.code === 'slot-locked'
        ? '이 칸 고정과 충돌'
        : '다른 칸 고정과 충돌',
};
