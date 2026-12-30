/** 시니어 합숙 뒤에 남은 섬 특훈권(T28 G5). 장수는 읽지 못하므로 쓸 수 있는 마지막 턴과 우정 수로만 말한다 */
import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import { replay, type StatName } from '../training/index.ts';
import {
  trainingAdvice,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const friend: TrainingPartner = {
  type: 'speed',
  band: 'orange',
  bond: 85,
  hint: false,
  friendship: true,
};
/** 스피드를 눌러 봤다. friends = 섬 특훈의 우정, trained = 스피드의 우정 */
const at = (
  t: Partial<AdviceTurn>,
  friends: number | null,
  trained = 0,
  state: 'ready' | 'none' = 'ready',
  x: Partial<AdviceInput> = {},
) => {
  const menu: TrainingMenuRead = {
    selected: 'speed',
    gains: [12, 0, 0, 0, 0],
    skillPt: 5,
    failRate: 0,
    partners: Array.from({ length: trained }, () => friend),
    friendshipButtons: STATS.map((s) => trained > 0 && s === 'speed'),
    hintButtons: STATS.map(() => false),
    islandSpecial: { state, friends: state === 'ready' ? friends : null, hint: false },
  };
  return trainingAdvice({
    state: replay([]),
    turn: { turn: 72, turnsLeft: null, stats: [], skillPt: 500, mood: 'best', energy: 90, ...t },
    scenarioId: 'mujinto',
    trainee: 't',
    runnerCardId: null,
    targetStats: null,
    gradeOf: () => null,
    skills: null,
    tiers: null,
    events: null,
    menus: [menu],
    ...x,
  });
};
const FINAL = { kind: 'special', why: 'final' };

describe('파이널즈 앞의 마지막 턴', () => {
  it('72턴, 또는 다음 턴이 목표 레이스인 71턴에는 우정이 없어도 섬 특훈이 추천이다', () => {
    for (const t of [{ turn: 72 }, { turn: 71, turnsLeft: 1 }])
      for (const friends of [0, 3, null]) expect(at(t, friends, 1).pick).toMatchObject(FINAL);
    expect(at({ turn: 71, turnsLeft: 1 }, 0, 1).alt).toMatchObject({ facts: { stat: 'speed' } });
  });
  it('체력이 낮아도 휴식이나 외출보다 먼저다', () => {
    expect(at({ energy: 30 }, 0).pick).toMatchObject(FINAL);
  });
  it('더 쓸 턴이 있거나 특훈권이 없으면 아니다', () => {
    for (const t of [{ turn: 71 }, { turn: 71, turnsLeft: 2 }, { turn: 70, turnsLeft: 1 }])
      expect(at(t, 0)).toMatchObject({ pick: null, alt: null });
    expect(at({ turn: 72 }, 0, 0, 'none').pick).toBeNull();
  });
  it('인자작은 그대로 둔다', () => {
    expect(at({ turn: 72 }, 0, 0, 'ready', { factorRun: true }).pick).toBeNull();
  });
});

describe('그 전의 남은 특훈권(65턴부터)', () => {
  const LEFT = { kind: 'special', why: 'leftover', friends: 2 };
  it('우정 2명이면, 추천할 훈련이 없을 때 추천이고 우정 훈련이 있으면 대안이다', () => {
    expect(at({ turn: 65 }, 2).pick).toMatchObject(LEFT);
    expect(at({ turn: 65 }, 2, 1).pick).toMatchObject({ kind: 'training' });
    expect(at({ turn: 65 }, 2, 1).alt).toMatchObject(LEFT);
  });
  it('우정이 1명이거나, 같은 수의 훈련이 있거나, 합숙 앞이면 말하지 않는다', () => {
    expect(at({ turn: 65 }, 1).pick).toBeNull();
    expect(at({ turn: 65 }, 2, 2).alt).toBeNull();
    expect(at({ turn: 60 }, 2).pick).toBeNull();
  });
});
