/** 보내는 글에 쓰는 이름 */
import type { Race } from '@uma/schema/data';
import type { TurnAction } from '../training-advice/index.ts';
import type { Mood, StatName } from '../training/index.ts';

export const STAT_NAMES: Readonly<Record<StatName, string>> = {
  speed: '스피드',
  stamina: '스태미나',
  power: '파워',
  guts: '근성',
  wit: '지능',
};
export const MOOD_NAMES: Readonly<Record<Mood, string>> = {
  best: '최상',
  good: '양호',
  normal: '보통',
  bad: '저조',
  worst: '최악',
};
const YEARS = ['주니어', '클래식', '시니어'];

/** 1~72턴 → '클래식 6월 후반' */
export const turnName = (turn: number) =>
  `${YEARS[Math.floor((turn - 1) / 24)]} ${Math.floor(((turn - 1) % 24) / 2) + 1}월 ${turn % 2 ? '전반' : '후반'}`;

const raceName = (r: Race) =>
  `${r.nameKo}(${r.grade}, ${r.terrain === 'dirt' ? '더트' : '잔디'} ${r.distance}m)`;

/** 고를 수 있는 행동의 이름 */
export function actionName(a: TurnAction): string {
  switch (a.kind) {
    case 'training':
      return `${STAT_NAMES[a.stat]} 훈련${a.pressed ? '' : '(안 눌러 봄, 값을 모름)'}`;
    case 'rest':
      return '휴식';
    case 'outing':
      return a.refill ? '체력을 채우는 외출' : '외출';
    case 'special':
      return '섬 특훈';
    case 'infirmary':
      return '양호실';
    case 'race': {
      const name = a.race ? raceName(a.race) : '출주표의 레이스';
      return `레이스 ${name}${a.entry ? ', 사용자가 출주표에 넣음' : ''}`;
    }
  }
}
