/**
 * 온존 계산 문구(docs/05 6장): 버튼은 동사 2~5자, 라벨은 명사, 메시지는 한 줄,
 * 설명은 도움말 아이콘에 넣고 값이 들어가는 문구는 함수로 둔다.
 */
import type { StaminaVerdict } from '@uma/domain/goal';

const hp = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('ko-KR')} HP`;
const pct = (r: number) => `${Math.round(r * 1000) / 10}%`;

export const m = {
  title: '온존 계산',
  help: '코스와 스탯으로 한 레이스를 달려 보고, 지구력 온존을 피하는지와 끝까지 버티는지를 봐요. 비공식 스태미나 계산기의 규칙을 따른 추정이에요',
  loadFailed: '코스 데이터를 불러오지 못했어요',
  retry: '다시 시도',
  saveFailed: '저장하지 못했어요',
  fromGoal: '목표 값 넣기',
  fromGoalHelp: '현재 목표의 코스, 각질, 마장, 기준 스태미나와 근성을 넣어요',
  filled: '목표 값을 넣었어요',
  reset: '처음 값',
  section: {
    course: '코스',
    build: '스탯',
    effects: '회복과 디버프',
    random: '무작위 요소',
    result: '판정',
  },
  course: {
    preset: '대회',
    presetNone: '직접 고르기',
    track: '경기장',
    course: '코스',
    pace: '각질',
    condition: '마장 상태',
  },
  stats: {
    speed: '스피드',
    stamina: '스태미나',
    power: '파워',
    guts: '근성',
    wit: '지능',
    help: '육성 화면의 표시값. 어느 스탯이든 1200을 넘은 분은 절반으로 계산해요',
    bonusSpeed: '스피드 더하기',
    bonusStamina: '스태미나 더하기',
    bonusHelp: '녹색 스킬처럼 레이스에서 더해지는 값',
    distance: '거리 적성',
    style: '각질 적성',
    mood: '컨디션',
  },
  moods: { 2: '절호조', 1: '호조', 0: '보통', [-1]: '부조', [-2]: '절부조' } as Record<
    number,
    string
  >,
  effects: {
    recovery: '회복 스킬',
    recoveryHelp: '온존 판정 전에 발동하는 것만 넣어요. 최대 HP를 넘는 회복은 버려져요',
    debuff: '스태미나 디버프',
    debuffHelp: '첫 온존 판정 전에 받는 것만 넣어요',
    rate: (r: number) => `${r}%`,
    total: (r: number) => `합계 ${r}%`,
    minus: (r: number) => `${r}% 하나 빼기`,
    plus: (r: number) => `${r}% 하나 더하기`,
    count: (r: number) => `${r}% 개수`,
  },
  random: {
    positionKeep: '위치 잡기',
    positionKeepHelp:
      '온존 판정 구간에서 2초마다 위치 잡기 조정(성립 80%)과 리드 확보(20%)로 HP를 써요',
    downhill: '내리막 모드',
    downhillHelp: '종반 전 내리막에서 지능에 따라 들어가고, 그동안 소모가 0.4배예요',
    temptation: '흥분',
    temptationHelp: (p: number) =>
      `발생률 ${p}%. 걸렸다고 보고 평균 지속시간만큼 소모 1.6배로 계산해요`,
    off: '끔',
    expected: '기대값',
    extreme: '극한 모드',
    extremeHelp: '끄면(평소) 온존 판정에 5% 여유를 더 둬요. 켜면 게임 판정 그대로예요',
  },
  verdict: {
    ample: '여유 있음',
    avoid: '온존 회피',
    finish: '완주 가능',
    short: '스태미나 부족',
  } satisfies Record<StaminaVerdict, string>,
  verdictLine: {
    ample: '온존을 피하고도 여유가 있어요',
    avoid: '온존을 겨우 피해요',
    finish: '온존이 걸릴 수 있지만 끝까지 달려요',
    short: '결승 전에 HP가 바닥날 수 있어요',
  } satisfies Record<StaminaVerdict, string>,
  result: {
    margin: '온존 라인과 차이',
    marginValue: hp,
    reach: '온존 라인 도달도',
    reachHelp: '판정 시작 시점 HP를 온존 회피 라인으로 나눈 값. 100%면 라인에 닿아요',
    finishLine: '완주',
    conserveLine: '온존 회피',
    usable: '판정 시작 HP',
    line: '온존 라인',
    finishLineHp: '완주 라인',
    maxHpHint: (n: number) => `최대 ${n.toLocaleString('ko-KR')} HP`,
    hpUnit: 'HP',
    safety: (s: number) => `안전율 ×${s.toFixed(2)}`,
    spurt: '라스트 스퍼트',
    duel: '스태미나 승부',
    full: '전력 스퍼트',
    duelHelp: (coef: number, bonus: number) =>
      `2101m 이상에서 스태미나 1200을 넘으면 최고 속도에 닿은 뒤 목표 속도가 올라요. 거리 계수 ${coef}, +${bonus}m/s`,
    fullHelp: '스피드 2000을 넘으면 최고 속도에 닿은 뒤 더 가속해요',
    yes: '발동',
    no: '안 함',
    rate: (r: number) => `발동 ${pct(r)}`,
    spurtMax: '최고 속도',
    spurtSlow: (r: number) => `속도 조정(최고 속도 ${pct(r)})`,
    spurtNone: '못 함',
    notEligible: '대상 아님',
    wasted: (n: number) => `넘친 회복 ${n.toLocaleString('ko-KR')} HP`,
    pk: (a: number, l: number) => `위치 잡기 조정 ${a}회, 리드 확보 ${l}회`,
    source: '규칙 출처',
    sourceHelp:
      '비공식 스태미나 계산기(gorillagame)의 공개 규칙과 상수를 따라 이 앱에서 새로 계산해요. 실제 레이스와 다를 수 있어요',
  },
  command: { group: '도구', open: '온존 계산 열기' },
};
