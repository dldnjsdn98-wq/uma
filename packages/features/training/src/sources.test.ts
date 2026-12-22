import { describe, expect, it } from 'vitest';
import { EMPTY_DECK } from '@uma/domain/training';
import { deckSelectionOf } from '@uma/feature-deck/selectors';
import { plannerTrainingsOf } from '@uma/feature-planner/selectors';
import { applySource, planParentLinks, sourceOptions } from './sources.ts';

const deckState = {
  trainee: '100101',
  plan: null,
  basis: 'mine',
  weighting: 'goal',
  includeLowerRarity: false,
  weights: { skill: 40, hint: 20, pt: 25, training: 15 },
  locked: ['30001', null, '30002', null, null, null],
  mainDeck: ['30010', '30011', '30012', '30013', '30014', '30015'],
  required: [],
  bookmarked: [],
  excluded: [],
  shrewd: false,
} as Parameters<typeof deckSelectionOf>[0];

const node = (index: number, cardId: string) =>
  ({
    index,
    instanceId: `n${index}`,
    cardId,
    mode: 'auto',
    factor: null,
    factorLocked: false,
  }) as const;
const plannerState = {
  settings: { runnerId: '100201' },
  draft: [
    node(0, ''),
    { ...node(1, '100301'), individualId: 'ind-3' },
    node(2, ''),
    node(3, '100401'),
    node(4, '100501'),
    node(5, '100601'),
  ],
} as unknown as Parameters<typeof plannerTrainingsOf>[0];

describe('덱·가계도 공개 selector(순수 함수)', () => {
  it('덱: 계획이 있으면 그 카드가 인자작 대상', () => {
    expect(deckSelectionOf(deckState).trainee).toBe('100101');
    expect(
      deckSelectionOf({ ...deckState, plan: { cardId: '100999', targetSkills: [] } }).trainee,
    ).toBe('100999');
    expect(deckSelectionOf(deckState).factorDeck).toEqual(deckState.locked);
  });
  it('가계도: 대상 카드와 부모가 있는 육성 단계만(최종 주자는 목표 주자로 채움)', () => {
    expect(plannerTrainingsOf(plannerState)).toEqual([
      {
        index: 0,
        depth: 0,
        trainee: '100201',
        parents: ['100301', null],
        parentIndividuals: ['ind-3', null],
      },
      {
        index: 1,
        depth: 1,
        trainee: '100301',
        parents: ['100401', '100501'],
        parentIndividuals: [null, null],
      },
    ]);
  });
});

describe('불러오기', () => {
  it('가계도 단계: 부모 칸에 연결해 둔 인자 개체를 같이 넘긴다(TRN-09), 다른 출처는 연결 없음', () => {
    const t = plannerTrainingsOf(plannerState);
    expect(planParentLinks({ kind: 'plan', index: 0 }, t)).toEqual(['ind-3', null]);
    expect(planParentLinks({ kind: 'main' }, t)).toEqual([null, null]);
  });

  const deck = deckSelectionOf(deckState);
  const trainings = plannerTrainingsOf(plannerState);
  it('출처 목록', () => {
    expect(sourceOptions(deck, trainings).map((o) => o.value)).toEqual([
      'main',
      'factor',
      'plan:0',
      'plan:1',
    ]);
    expect(sourceOptions(null, [])).toEqual([]);
  });
  it('본육성 덱은 서포트만, 인자작 덱은 육성마 + 고정 칸, 빈 칸은 지우지 않는다', () => {
    const start = {
      ...EMPTY_DECK,
      supports: ['39999', '39998', null, null, null, null],
      trainee: '100777',
    };
    const main = applySource(start, { kind: 'main' }, deck, trainings);
    expect(main.supports).toEqual(deck.mainDeck);
    expect(main.trainee).toBe('100777');
    const factor = applySource(start, { kind: 'factor' }, deck, trainings);
    expect(factor.trainee).toBe('100101');
    expect(factor.supports).toEqual(['30001', '39998', '30002', null, null, null]);
  });
  it('가계도 단계는 육성마와 부모 2명', () => {
    const d = applySource(EMPTY_DECK, { kind: 'plan', index: 1 }, deck, trainings);
    expect(d).toMatchObject({ trainee: '100301', parents: ['100401', '100501'] });
    expect(applySource(EMPTY_DECK, { kind: 'plan', index: 9 }, deck, trainings)).toBe(EMPTY_DECK);
  });
});
