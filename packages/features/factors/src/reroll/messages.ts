import { REROLL_CLOSE_POINTS, type RerollPassed, type RerollPickReason } from '@uma/domain/factors';

/** '외 n종'. '외'와 수가 다른 줄로 갈라지지 않게 줄바꿈하지 않는 빈칸으로 묶는다(D472) */
const others = (n: number, unit: '종' | '개') => `외\u00a0${n}${unit}`;

/** 까닭 하나의 두 모양: 뒤에 다른 까닭이 이어질 때와 끝날 때 */
function reasonText(r: RerollPickReason): [string, string] {
  switch (r.kind) {
    case 'met':
      return r.met === r.total
        ? ['조건 인자를 혼자 다 채웠고', '조건 인자를 모두 채운 회차는 이것뿐이에요']
        : [
            `조건 인자를 ${r.met}/${r.total} 채워 가장 많고`,
            `조건 인자를 ${r.met}/${r.total} 채워 가장 많아요`,
          ];
    case 'lacking':
      return [
        `조건 인자의 부족한 별이 ${r.stars}개로 가장 적고`,
        `조건 인자의 부족한 별이 ${r.stars}개로 가장 적어요`,
      ];
    case 'skills': {
      const what =
        r.by === 'types'
          ? [`유효 스킬이 ${r.count}종 더 많`]
          : r.by === 'stars'
            ? [`유효 스킬의 별이 ${r.count}개 더 많`]
            : ['유효 스킬이 더 좋'];
      return [`${what}고`, `${what}아요`];
    }
    case 'stats':
      return [
        `청인자(${r.factor} ${r.stars}★)가 더 좋고`,
        `청인자(${r.factor} ${r.stars}★)가 더 좋아요`,
      ];
    case 'aptitude':
      return [
        `적인자(${r.factor} ${r.stars}★)가 목표에 더 맞고`,
        `적인자(${r.factor} ${r.stars}★)가 목표에 더 맞아요`,
      ];
    case 'unique':
      return ['고유·시나리오 인자가 더 좋고', '고유·시나리오 인자가 더 좋아요'];
  }
}

/** 견준 회차에 없는 유효 스킬. 수의 차이(더 많은 종 수)와 섞이지 않게 따로 말한다 */
function onlyHere(names: readonly string[], versus: number | null): string {
  if (!names.length) return '';
  const rest = names.length > 2 ? ` ${others(names.length - 2, '종')}` : '';
  return `. ${versus === null ? '추천' : rm.round(versus)}에 없는 것: ${names.slice(0, 2).join(', ')}${rest}`;
}

/** 유효 스킬이 가장 많은 회차가 추천이 아닌 까닭 */
function behindText(r: RerollPickReason): string {
  switch (r.kind) {
    case 'met':
      return `조건 인자는 ${r.met}/${r.total}만 채웠어요`;
    case 'lacking':
      return `조건 인자의 별이 ${r.stars}개 모자라요`;
    case 'skills':
      return r.by === 'stars'
        ? `별은 추천이 ${r.count}개 더 많아요`
        : '스킬 가치는 추천이 더 높아요';
    case 'stats':
      return `청인자는 추천(${r.factor} ${r.stars}★)이 더 좋아요`;
    case 'aptitude':
      return `적인자는 추천(${r.factor} ${r.stars}★)이 더 맞아요`;
    case 'unique':
      return '고유·시나리오 인자는 추천이 더 좋아요';
  }
}

/** 회차 이름의 마지막 글자(인자, 일, 이, 삼 …)에 받침이 있는지 */
const closed = (round: number) => round !== 0 && '013678'.includes(String(round).at(-1)!);
const withJosa = (round: number, a: string, b: string) => rm.round(round) + (closed(round) ? a : b);
/** roundList 뒤에 붙는 '이/가'. 넷부터는 '외 n개'로 끝난다 */
const lastJosa = (rounds: readonly number[]) =>
  rounds.length <= 3 && closed(rounds.at(-1)!) ? '이' : '가';

const roundList = (rounds: readonly number[]) =>
  rounds.slice(0, 3).map(rm.round).join(', ') +
  (rounds.length > 3 ? ` ${others(rounds.length - 3, '개')}` : '');

/** 재획득 비교 화면 문구(FAC-11, docs/05 6장) */
export const rm = {
  title: '재획득 비교',
  help: '기존 인자(처음 받은 것)와 재획득한 결과를 회차별로 비교해요. 어느 결과를 남길지는 게임에서 정해요',
  back: '인자 평가',
  backToList: '목록',
  add: '새 육성',
  read: '화면에서 읽기',
  defaultName: '육성 결과',
  empty: '아직 모아 둔 육성 결과가 없어요',
  notFound: '재획득 묶음을 찾을 수 없어요',
  failed: '저장하지 못했어요. 다시 시도해 주세요',
  name: '육성 이름',
  round: (n: number) => (n === 0 ? '기존 인자' : `재획득 ${n}`),
  /** 폰의 인자별 표: 열이 좁아 숫자만 적는다(뜻은 phoneLegend) */
  roundShort: (n: number) => (n === 0 ? '기존' : String(n)),
  starsShort: (stars: number | null) => (stars === null ? '?' : `${stars}★`),
  phoneLegend: (unsure: boolean) =>
    `숫자 열은 재획득 회차${unsure ? ', ?는 별 수를 모르거나 엇갈린 인자' : ''}`,
  addRound: (n: number) => `${rm.round(n)} 추가`,
  noRounds: '처음 받은 인자부터 넣어 주세요',
  col: {
    name: '육성',
    rounds: '회차',
    kept: '남긴 회차',
    updated: '최근 수정',
    rank: '순위',
    round: '회차',
    goals: '목표',
    lacking: '부족한 목표',
    count: '전체',
    colors: '청·적·녹',
    effective: '유효 스킬',
  },
  recommended: '추천',
  /** 녹인자는 이름이 길어 색 이름만 적는다 */
  unique: '녹',
  factor: (name: string, stars: number | null) => `${name} ${rm.starsShort(stars)}`,
  effective: (n: number) => (n ? `유효 ${n}종` : '유효 스킬 없음'),
  guided: (n: number) => `공략 ${n}`,
  more: (n: number) => others(n, '종'),
  notInPick: '추천에 없음',
  noneInPick: '모두 추천에 없음',
  showAll: '모두 보기',
  fold: '접기',
  toggle: (round: number, open: boolean): string =>
    `${rm.round(round)} 유효 스킬 ${open ? '접기' : '모두 보기'}`,
  basis: { required: '필수', bookmark: '북마크', guide: '공략', conditional: '조건부' },
  rank: (n: number) => `${n}위`,
  met: (n: number, all: number) => `${n}/${all} 채움`,
  allMet: '모두 채움',
  incomplete: '덜 읽음',
  incompleteHelp: '목록을 끝까지 넣지 않은 회차예요. 순위를 매기지 않아요',
  complete: '끝까지 넣음',
  completeHelp: '이 회차의 인자를 빠짐없이 넣었어요. 켜야 순위에 들어가요',
  kept: '남김',
  keep: '남긴 회차로 표시',
  unkeep: '표시 해제',
  register: '개체로 등록',
  registered: '개체로 등록했어요',
  openIndividual: '개체 열기',
  noRequired: '없음',
  criteria: '조건 인자',
  criteriaNote: '꼭 남길 인자를 정하면 먼저 견줘요',
  settings: '비교 조건',
  lack: (name: string, actual: number | null, stars: number) =>
    actual === null ? `${name} ?/${stars}★` : `${name} ${actual}/${stars}★`,
  types: (n: number) => `${n}종`,
  unreviewed: (n: number) => `확인 전 ${n}`,
  byFactor: '인자별로 보기',
  unsureLegend: '☆☆☆ ?는 별 수를 모르거나 엇갈린 인자',
  /** 회차 추천 */
  pick: {
    label: '회차 추천',
    title: (round: number): string => `${withJosa(round, '을', '를')} 추천해요`,
    none: '추천까지 조금 남았어요',
    /** versus: 견준 회차. 모든 회차보다 앞선 까닭이면 null */
    reasons: (reasons: readonly RerollPickReason[], versus: number | null): string => {
      const last = reasons.at(-1);
      return (
        (versus === null ? '' : `${rm.round(versus)}보다 `) +
        reasons.map((r) => reasonText(r)[r === last ? 1 : 0]).join(' ') +
        (last?.kind === 'skills' ? onlyHere(last.names, versus) : '')
      );
    },
    mostSkills: ({ types, behind }: RerollPassed): string =>
      `유효 ${types}종으로 가장 많지만 ${behindText(behind)}`,
    passed: (round: number, why: string): string => `${rm.round(round)}: ${why}`,
    alternative: (round: number, why: string): string => `대안: ${rm.round(round)}. ${why}`,
    close: (rounds: readonly number[]): string =>
      `${roundList(rounds)}${lastJosa(rounds)} 비슷해요`,
    closeScore: `목표 점수 차이가 ${REROLL_CLOSE_POINTS}점 이하예요`,
    closeRequired: '조건 인자를 똑같이 채웠어요. 목표를 정하면 더 견줘요',
    leading: (rounds: readonly number[]): string =>
      `${roundList(rounds)}${lastJosa(rounds)} 앞서 있어요`,
    check: (checks: readonly { round: number; name: string }[]): string =>
      `${rm.round(checks[0]!.round)}의 ${checks[0]!.name} 별${
        checks.length > 1 ? ` ${others(checks.length - 1, '개')}` : ''
      }을 확인하면 정할 수 있어요`,
    open: (round: number): string => `${rm.round(round)} 열기`,
    oneRound: '다른 회차도 넣으면 추천이 나와요',
    incomplete: '끝까지 넣은 회차가 둘 이상이면 추천이 나와요',
    noBasis: '목표를 정하면 추천이 나와요',
    skipped: (rounds: readonly number[]): string => `덜 읽은 회차는 뺐어요(${roundList(rounds)})`,
  },
  photo: '사진 인식',
  columns: '열 수',
  removeRound: '회차 삭제',
  removeRoundConfirm: (n: number) => `'${rm.round(n)}' 회차를 삭제할까요?`,
  remove: '묶음 삭제',
  removeConfirm: (name: string) => `'${name}' 묶음과 회차 기록을 삭제할까요?`,
  removeKeepsIndividual: '등록한 개체는 남아요',
  removed: '삭제했어요',
  cancel: '취소',
};
