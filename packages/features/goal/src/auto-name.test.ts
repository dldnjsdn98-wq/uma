import { beforeAll, describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import type { GoalTarget } from '@uma/schema/goal';
import { defaultGoalName, isAutoName } from './auto-name.ts';
import { loadBase, setDataClient, type BaseData } from './data.ts';

let base: BaseData;
beforeAll(async () => {
  setDataClient(createDataClient({ fetchJson: readFromDirectory() }));
  base = await loadBase();
});

const custom = (trackId: number): GoalTarget => ({
  kind: 'custom',
  ground: 1,
  distance: 1800,
  trackId,
  turn: 0,
  season: 0,
  weather: 0,
  condition: 0,
  banned: [],
});

describe('자동 이름(D94)', () => {
  it('앱이 붙인 이름은 대상과 각질이 무엇이든 자동으로 본다', () => {
    const targets: GoalTarget[] = [
      ...base.competitions.map((c) => ({ kind: 'competition' as const, competitionId: c.id })),
      ...base.races.map((r) => ({
        kind: 'race' as const,
        courseKey: r.courseKey,
        raceId: r.id,
        season: 0,
        weather: 0,
        condition: 0,
      })),
      { kind: 'race', courseKey: '10906', season: 0, weather: 0, condition: 0 },
      custom(0),
      custom(10009),
    ];
    for (const t of targets)
      for (const pace of ['escape', '2'] as const) {
        const name = defaultGoalName(base, t, pace);
        expect(isAutoName(base, name), name).toBe(true);
      }
  });

  it('예상 대회가 확정되어 "(예상)"이 빠져도 자동 이름이다', () => {
    const c = base.competitions.find((x) => x.name.endsWith(' (예상)'))!;
    const confirmed = {
      ...base,
      competitions: [{ ...c, name: c.name.replace(' (예상)', '') }],
    };
    expect(isAutoName(confirmed, `${c.name} 선행`)).toBe(true);
  });

  it('직접 지은 이름은 자동으로 보지 않는다', () => {
    for (const name of [
      '한신',
      '마일 챔피언십',
      '마일 챔피언십 선행 연습',
      '우리 팀 선행',
      '선행',
      '',
    ])
      expect(isAutoName(base, name), name).toBe(false);
  });
});
