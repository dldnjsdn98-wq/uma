import { describe, expect, it } from 'vitest';
import type { AdviceGroup, TrainingFacts, TurnChoice } from '@uma/domain/training-advice';
import raceData from '../../../../data/generated/races.json';
import type { Race } from '@uma/schema/data';
import type { NoChoice } from '@uma/domain/training';
import { choiceDiag, planDiag, settingsDiag } from './advice-diag.ts';

const RACES = raceData.items as unknown as Race[];
const NHK = RACES.find((r) => r.nameKo === 'NHK 마일컵')!;
const TURN =
  (NHK.schedule[0]!.year - 1) * 24 + (NHK.schedule[0]!.month - 1) * 2 + NHK.schedule[0]!.half;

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
  names: [NHK.nameKo],
} as const;
const line = (pick: TurnChoice | null, alt: TurnChoice | null = null, turn: number | null = 61) =>
  planDiag({ pick, alt }, turn, RACES);

it('추천, 대안, 더 눌러 볼 훈련을 한 줄로 적는다', () => {
  expect(
    line(
      { ...training({ friendship: true, failRate: 4 }), more: 'power' },
      { kind: 'rest', why: 'energy', energy: 40, minFail: 4 },
    ),
  ).toBe('UmaCapture advice turn=61 pick=wit:friendship,fail=4 alt=rest:energy more=power');
  expect(line(null, null, null)).toBe('UmaCapture advice turn=n pick=n alt=n');
});

describe('추천 하나', () => {
  const pick = (c: TurnChoice, turn = 61) => /pick=(\S+)/.exec(line(c, null, turn))![1];
  it.each<[TurnChoice, string]>([
    [training({ plan: 1, friendship: true }), 'wit:plan,fail=0'],
    [training({ bond: 2, failRate: null }), 'wit:bond,fail=n'],
    [
      training({ hint: { supportId: null, names: ['가'] } }, { best: true }),
      'wit:hint,fail=0,best=1',
    ],
    [training({ fill: 20 }), 'wit:fill,fail=0'],
    [training({ needPt: 90 }), 'wit:skillPt,fail=0'],
    [training({}, { versus: { better: 'bond', by: 1, worse: 'fail' } }), 'wit:bond<fail,fail=0'],
    [
      { kind: 'press', why: 'friendship', stats: ['speed', 'wit'], names: [] },
      'press.speed+wit:friendship',
    ],
    [{ kind: 'press', why: 'reread', stats: ['guts'], names: [] }, 'press.guts:reread'],
    [{ kind: 'special', why: 'expiring', friends: 2, hint: false }, 'special:expiring'],
    [{ kind: 'outing', why: 'gimmick', gimmick: '기믹의 이름' }, 'outing:gimmick,gimmick=1'],
  ])('%#: 행동과 규칙', (c, want) => expect(pick(c)).toBe(want));
  it('인자작은 힌트가 우정보다 먼저다. 기믹 말고 이유가 없으면 기믹이다', () => {
    const both = training({ friendship: true, hint: { supportId: null, names: ['가'] } });
    expect(pick(both)).toBe('wit:friendship,fail=0');
    expect(planDiag({ pick: both, alt: null, factorRun: true }, 61, RACES)).toContain('wit:hint,');
    expect(pick({ ...training({}), gimmick: '이름' })).toBe('wit:gimmick,fail=0,gimmick=1');
  });
  it('레이스는 id로 적고, 팬 수·연속 출전·특훈권을 붙인다', () => {
    expect(pick({ ...race, names: [...race.names] }, TURN)).toBe(`race.${NHK.id}:weak`);
    const more = { needs: [20_000], inRow: 2, last: true, ticket: true as const };
    expect(pick({ ...race, names: [...race.names], ...more }, TURN)).toBe(
      `race.${NHK.id}:weak,need=20000,last=1,row=2,ticket=1`,
    );
    expect(pick({ ...race, names: ['자료에 없는 레이스'] })).toBe('race.n:weak');
    const entry = {
      kind: 'race',
      why: 'entry',
      cost: null,
      lowEnergy: null,
      streak: null,
    } as const;
    expect(pick({ ...entry, raceId: NHK.id, name: NHK.nameKo, fansShort: 6000 })).toBe(
      `race.${NHK.id}:entry,short=6000`,
    );
    // 직접 적은 이름이 id 자리에 있어도 내보내지 않는다
    expect(pick({ ...entry, raceId: '직접 적은 이름', name: null })).toBe('race.n:entry');
  });
});

it('설정은 켰는지, 끈 종류, 레이스 자료의 수를 적는다(D502)', () => {
  const at = (on: boolean, off: AdviceGroup[], races = 312) =>
    settingsDiag({ on, off: new Set(off), races });
  expect(at(true, [])).toBe('UmaCapture advice settings on=1 off=n races=312');
  expect(at(true, ['race'])).toBe('UmaCapture advice settings on=1 off=race races=312');
  expect(at(false, ['race', 'events'], 0)).toBe(
    'UmaCapture advice settings on=0 off=race,events races=0',
  );
});

it('선택지는 이벤트의 id와 1부터 세는 번호로 적는다', () => {
  const advice = {
    choiceIndex: 1,
    reason: { kind: 'energy', energy: 40, gain: 30 },
    branched: false,
    harm: { chainEnds: null, statuses: [] },
  } as const;
  const pick = { ...advice, harm: { chainEnds: null, statuses: [] } };
  expect(choiceDiag('s30001-af8941e6', { pick, none: null })).toBe(
    'UmaCapture advice event=s30001-af8941e6 choice=2 why=energy',
  );
  const none = (n: NoChoice) => choiceDiag('e', { pick: null, none: n });
  expect(none({ why: 'same' })).toBe('UmaCapture advice event=e choice=n why=same');
  expect(none({ why: 'unread', what: 'energy' })).toContain(' choice=n why=unread:energy');
  expect(none({ why: 'harm', of: 'stat', harm: pick.harm })).toContain(' choice=n why=harm:stat');
  expect(none({ why: 'trade', of: 'bond', lose: 'energy' })).toContain(' why=trade:bond<energy');
});
