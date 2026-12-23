import type { TrainingScenario } from '@uma/schema/data';
import { FactorRaisingInput } from '@uma/schema/factors';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_DECK,
  raisingInfo,
  replay,
  type HintState,
  type TrainingEntry,
  type TrainingState,
} from './index.ts';

const scenarios = [
  { id: 'mujinto', nameKo: '무인도에 어서 오세요', aliases: ['무인도'] },
] as unknown as TrainingScenario[];
const hint = (skillId: string, more: Partial<HintState> = {}): HintState => ({
  skillId,
  hintLv: 1,
  sources: [],
  uncertain: false,
  manual: false,
  ...more,
});
type Input = Pick<TrainingState, 'deck' | 'parentLinks' | 'hints'>;
const empty: Input = { deck: EMPTY_DECK, parentLinks: [null, null], hints: {} };

describe('육성 기록의 키운 정보(FAC-12)', () => {
  it('시나리오·육성마·서포트·연결한 부모 개체·받은 힌트', () => {
    const state: Input = {
      deck: {
        scenario: '무인도',
        trainee: '107702',
        supports: ['30179', null, null, '30032', '30215', '30257'],
        parents: ['110501', '100501'],
      },
      parentLinks: ['ind-a', null],
      hints: {
        b: hint('200462', { hintLv: 3 }),
        a: hint('200192'),
        // 흐리게 읽은 힌트와 뺀 힌트는 넘기지 않는다
        c: hint('200332', { uncertain: true }),
        d: hint('200762', { hintLv: 0, manual: true }),
      },
    };
    expect(raisingInfo(state, scenarios)).toEqual({
      scenario: 'mujinto',
      trainee: '107702',
      supports: ['30179', null, null, '30032', '30215', '30257'],
      parents: ['ind-a', null],
      hintSkillIds: ['200192', '200462'],
      source: 'training',
    });
  });

  it('모르는 칸은 비운 채, 아는 것이 없으면 null', () => {
    expect(raisingInfo(empty, scenarios)).toBeNull();
    const only = {
      ...empty,
      deck: { ...EMPTY_DECK, scenario: '모르는 시나리오', supports: ['30179'] },
    };
    expect(raisingInfo(only, scenarios)).toEqual({
      scenario: null,
      trainee: null,
      supports: ['30179', null, null, null, null, null],
      parents: [null, null],
      hintSkillIds: [],
      source: 'training',
    });
  });

  it('받는 쪽의 형식에 맞는다. 같은 개체를 부모 두 칸에 넣지 않는다', () => {
    const state: Input = { ...empty, parentLinks: ['ind-b', 'ind-b'] };
    const info = raisingInfo(state, scenarios)!;
    expect(info.parents).toEqual(['ind-b', null]);
    expect(FactorRaisingInput.safeParse(info).success).toBe(true);
  });

  it('연결할 개체 자신과 지워진 개체는 부모로 넘기지 않는다', () => {
    const state: Input = { ...empty, parentLinks: ['me', 'ind-b'] };
    expect(raisingInfo(state, scenarios, (id) => id !== 'me')!.parents).toEqual([null, 'ind-b']);
  });

  it('저장된 기록에서 바로 만든다', () => {
    const log = [
      { kind: 'deck', deck: { trainee: '100101' } },
      { kind: 'link-parent', slot: 1, individualId: 'ind-b' },
      { kind: 'set-hint', skillId: '200192', hintLv: 2 },
    ].map((e, i) => ({ ...e, key: `k${i}`, seq: i + 1, at: i }) as TrainingEntry);
    expect(raisingInfo(replay(log), scenarios)).toMatchObject({
      trainee: '100101',
      parents: [null, 'ind-b'],
      hintSkillIds: ['200192'],
    });
  });
});
