import { describe, expect, it } from 'vitest';
import { buildScenarioEvents } from '../src/steps/scenario-events';

const known = {
  scenarioIds: new Set(['mujinto']),
  skills: [{ id: '200461', name: '텐션 오르는데!' }],
  common: [],
};
const src = (over: object = {}, nameKo = '텐션 오르는데!') => ({
  note: '',
  sources: [{ name: 'x', checkedAt: '2026-12-29' }],
  items: [
    {
      scenarioId: 'mujinto',
      nameKo: '새 이벤트',
      choices: [
        {
          label: '가',
          outcomes: [
            { when: null, rewards: [{ type: 'skillHint', skillId: '200461', nameKo, hintLv: 1 }] },
          ],
        },
        { label: '나', outcomes: [] },
      ],
      reason: 'x',
      ...over,
    },
  ],
});

describe('시나리오 이벤트', () => {
  it('확인하지 못한 결과는 비워 둔다', () => {
    const [e] = buildScenarioEvents(src(), known).items;
    expect(e!.choices.map((c) => c.outcomes.length)).toEqual([1, 0]);
  });
  it('없는 시나리오, 공통에도 있는 제목, 맞지 않는 스킬이면 멈춘다', () => {
    expect(() => buildScenarioEvents(src({ scenarioId: 'x' }), known)).toThrow('없는 시나리오');
    expect(() => buildScenarioEvents(src({}, '다른 스킬'), known)).toThrow('맞지 않음');
    const [same] = buildScenarioEvents(src(), known).items;
    expect(() => buildScenarioEvents(src(), { ...known, common: [same!] })).toThrow('공통 이벤트');
  });
});
