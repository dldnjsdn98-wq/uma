import { expect, it } from 'vitest';
import type { TrainingFacts, TurnChoice } from '@uma/domain/training-advice';
import { planDiag } from './advice-diag.ts';

const facts = (x: Partial<TrainingFacts> = {}): TrainingFacts => ({
  stat: 'wit',
  plan: null,
  friendship: false,
  friends: null,
  bond: 0,
  bondMore: false,
  hint: null,
  fill: null,
  fills: {},
  skillPt: 10,
  needPt: null,
  failRate: 0,
  safeFail: 10,
  shown: { friends: 0, bond: 0, mark: false, gain: 10 },
  unknown: [],
  ...x,
});
type Training = Extract<TurnChoice, { kind: 'training' }>;
const training = (f: Partial<TrainingFacts>, x: Partial<Training> = {}): TurnChoice => ({
  kind: 'training',
  facts: facts(f),
  seen: 5,
  fillsMost: null,
  onlySafe: false,
  best: false,
  ...x,
});
const race = {
  kind: 'race',
  why: 'weak',
  last: false,
  fansLeft: null,
  milestone: null,
  cost: 20,
  streakRisk: true,
  terrain: 'turf',
  distance: 'mile',
  names: ['NHK 마일컵'],
} as const;
const entry = {
  kind: 'race',
  why: 'entry',
  raceId: '100101',
  name: '페브러리 스테이크스',
  cost: null,
  lowEnergy: null,
  streak: null,
} as const;
const line = (pick: TurnChoice | null, alt: TurnChoice | null = null) =>
  planDiag({ pick, alt }, 61);

it('확인표 도구가 읽는 모양이다', () => {
  expect(
    line(
      { ...training({}, { best: true }), more: 'power' },
      { kind: 'rest', why: 'energy', energy: 40, minFail: 4 },
    ),
  ).toBe(
    'UmaCapture advice turn=61 pick=training:wit/best alt=rest/energy more=power needs=n row=n',
  );
  expect(line(null)).toBe('UmaCapture advice turn=61 pick=n alt=n more=n needs=n row=n');
});

it.each<[TurnChoice, string]>([
  [training({}, { best: true, fillsMost: 'wit', onlySafe: true }), 'training:wit/best'],
  [training({}, { fillsMost: 'all', onlySafe: true }), 'training:wit/fills'],
  [training({}, { onlySafe: true }), 'training:wit/safe'],
  [training({ friendship: true }), 'training:wit/other'],
  [{ kind: 'press', why: 'reread', stats: ['wit', 'speed'], names: [] }, 'press:wit+speed/reread'],
  [{ kind: 'press', why: 'hint', stats: ['guts'], names: ['스킬'] }, 'press:guts/hint'],
  [{ kind: 'special', why: 'expiring', friends: 2, hint: false }, 'special/expiring'],
  [{ kind: 'outing', why: 'gimmick', gimmick: '기믹의 이름' }, 'outing/gimmick'],
  [{ ...race, names: [...race.names] }, 'race/weak'],
  [entry, 'race:100101/entry'],
  // 직접 적은 이름이 id 자리에 있어도 내보내지 않는다
  [{ ...entry, raceId: '직접 적은 이름' }, 'race:n/entry'],
])('추천 하나: %#', (c, want) => {
  expect(/ pick=(\S+) alt=n /.exec(line(c))![1]).toBe(want);
  expect(line(c)).toMatch(/^[\x20-\x7e]+$/);
});

it('필요한 팬 수와 이어 나간 수는 추천이나 대안의 레이스에서 적는다', () => {
  const far = { ...race, names: ['가', '나'], needs: [20_000, 350], inRow: 2 };
  expect(line(far)).toMatch(/ needs=20000 row=2$/);
  expect(line(training({}), far)).toMatch(/ needs=20000 row=2$/);
  // 이유에 보이는 것은 가장 앞 레이스의 것뿐이다
  expect(line({ ...far, needs: [null, 350] })).toMatch(/ needs=n row=2$/);
  expect(line({ ...entry, fansShort: 4000, inRow: 1 })).toMatch(/ needs=n row=1$/);
});
