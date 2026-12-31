import { describe, expect, it } from 'vitest';
import type { SkillIndexFile, SkillIndexItem } from '@uma/schema/data';
import type { SkillGrade } from '@uma/schema/goal';
import { buildSkillIndex } from '../skills/index.ts';
import { buildFactorCatalog } from './catalog.ts';
import { NO_GOAL_CONTEXT } from './context.ts';
import { classifyFactor } from './evaluate.ts';
import { factorSkillIds, originFinder, overlapFinder, type RaisingSources } from './origins.ts';

const skill = (id: string, name: string, over: Partial<SkillIndexItem> = {}): SkillIndexItem => ({
  id,
  name,
  localized: true,
  rarity: 1,
  category: null,
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [],
  hintSupports: [],
  eventSupports: [],
  ...over,
});
const items = [
  // 한 계열: 금색 10 → ◎ 11 → ○ 12 → × 13
  skill('10', '코너의 명인', { rarity: 2, factorEligible: false, versions: ['11', '12', '13'] }),
  skill('11', '코너◎', { versions: ['10', '12', '13'] }),
  skill('12', '코너○', { versions: ['10', '11', '13'] }),
  skill('13', '코너×', { versions: ['10', '11', '12'] }),
  skill('20', '직선 질주'),
  skill('30', '점화'),
  skill('40', '외딴 스킬'),
  skill('50', '목표 스킬'),
  skill('60', '언덕 서투름'),
  // 출발 지연 배율(효과 10): 1배보다 크면 약점이다(D151)
  skill('200432', '집중력', { versions: ['200433'] }),
  skill('200433', '게이트 난동', { versions: ['200432'] }),
  skill('90', '고유 계승', { inherited: true, factorEligible: false }),
];
const detail = (id: string, value: number, type = 1) => ({
  id,
  nameJa: null,
  description: '',
  groups: [
    {
      baseTime: null,
      cooldown: null,
      precondition: '',
      condition: '',
      effects: [{ type, value, target: 1 }],
    },
  ],
});
const index = buildSkillIndex(
  { items } as unknown as SkillIndexFile,
  {
    items: [
      detail('60', -1),
      detail('20', 1),
      detail('200432', 9000, 10),
      detail('200433', 15000, 10),
    ],
  } as never,
);

const support = (id: string, hintSkills: string[], eventSkills: string[] = []) => ({
  id,
  hintSkills,
  eventSkills,
});
const card = (id: string, s: Partial<Record<'innate' | 'awakening' | 'event', string[]>>) => ({
  id,
  skills: { unique: [], innate: [], awakening: [], event: [], evolution: [], ...s },
});

describe('originFinder', () => {
  const src: RaisingSources = {
    supports: [support('s1', ['12']), support('s2', [], ['10', '20'])],
    trainee: card('c1', { awakening: ['20'], event: ['12'] }),
    scenario: { id: 'aoharu', skillIds: ['30'] },
    parents: [
      { id: 'mom', skillIds: ['11'] },
      { id: 'dad', skillIds: ['30'] },
    ],
    hintSkillIds: ['12'],
  };
  const origin = originFinder(src, index);

  it('얻을 수 있는 길을 모두 준다. 같은 계열(◎, 금색)에서 온 길도 넣는다', () => {
    expect(origin('12').routes).toEqual([
      { kind: 'support', cardId: 's2', via: 'event' },
      { kind: 'support', cardId: 's1', via: 'hint' },
      { kind: 'trainee', cardId: 'c1', via: 'event' },
      { kind: 'inherit', individualId: 'mom' },
    ]);
    expect(origin('12').hinted).toBe(true);
    expect(origin('30').routes).toEqual([
      { kind: 'inherit', individualId: 'dad' },
      { kind: 'scenario', scenarioId: 'aoharu' },
    ]);
  });

  it('길이 없으면 비어 있다(모름)', () => {
    expect(origin('40')).toEqual({ routes: [], hinted: false });
    expect(originFinder({ ...src, scenario: null, parents: [] }, index)('30').routes).toEqual([]);
  });

  it('약점 스킬은 같은 계열의 길을 빌리지 않는다', () => {
    expect(origin('13')).toEqual({ routes: [], hinted: false });
  });
});

describe('overlapFinder', () => {
  const grades: Record<string, SkillGrade> = { '50': 'core', '10': 'required' };
  const main = {
    runner: card('r', { innate: ['20'], awakening: ['10'], event: ['30'] }),
    supports: [support('s9', ['20'])],
    grandparents: [{ id: 'mom', skillIds: ['40'] }],
    gradeOf: (id: string) => grades[id] ?? 'none',
  };
  const kindOf = (id: string, over: Partial<typeof main> = {}) =>
    overlapFinder({ ...main, ...over }, index)(id)?.kind;

  it('다섯 가지로 나눈다', () => {
    expect(kindOf('20')).toBe('covered');
    expect(kindOf('12')).toBe('awakening');
    expect(kindOf('30')).toBe('chance');
    expect(kindOf('40')).toBe('chance');
    expect(kindOf('50')).toBe('keep');
    expect(kindOf('40', { grandparents: [] })).toBe('none');
  });

  it('목표에 도움이 되는지는 같은 계열까지 보고, 사용자의 필수는 등급이 불필요여도 도움이 된다고 본다', () => {
    const useful = (id: string, required: string[] = []) =>
      overlapFinder({ ...main, required: new Set(required) }, index)(id)!.useful;
    expect([useful('50'), useful('12'), useful('20'), useful('40')]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(useful('40', ['40'])).toBe(true);
    // 필수로 정했다고 겹침의 갈래가 바뀌지는 않는다
    expect(overlapFinder({ ...main, required: new Set(['40']) }, index)('40')!.kind).toBe('chance');
  });

  it('겹치는 길을 모두 준다', () => {
    expect(overlapFinder(main, index)('20')!.routes).toEqual([
      { kind: 'support', cardId: 's9', via: 'hint' },
      { kind: 'trainee', cardId: 'r', via: 'innate' },
    ]);
  });

  it('주자가 ○만 가졌으면 ◎ 인자는 겹침, ◎를 가졌으면 ○ 인자는 빼도 됨', () => {
    expect(kindOf('11', { runner: card('r', { innate: ['12'] }) })).toBe('chance');
    expect(kindOf('12', { runner: card('r', { innate: ['11'] }) })).toBe('covered');
  });

  it('주자나 본육성 덱을 모르면 남기기로 단정하지 않는다', () => {
    expect(kindOf('50', { runner: null as never })).toBe('target');
    expect(kindOf('50', { supports: [] })).toBe('target');
    // 부모 개체를 몰라도 주자와 덱을 알면 남기기다
    expect(kindOf('50', { grandparents: [] })).toBe('keep');
    // 아는 것 안에서 겹치면 그대로 겹침이다
    expect(kindOf('40', { runner: null as never, supports: [] })).toBe('chance');
  });

  it('목표가 금색 상위 스킬이어도 남기기로 본다', () => {
    expect(kindOf('12', { runner: card('r', {}) })).toBe('keep');
  });

  it('×와 약점 스킬은 겹침에서 뺀다', () => {
    const grandparents = [{ id: 'mom', skillIds: ['13', '60'] }];
    expect(kindOf('13', { grandparents })).toBeUndefined();
    expect(kindOf('60', { grandparents })).toBeUndefined();
    const runner = card('r', { innate: ['200432'] });
    expect(kindOf('200433', { runner })).toBeUndefined();
    expect(
      kindOf('200432', {
        runner: card('r', {}),
        grandparents: [{ id: 'mom', skillIds: ['200433'] }],
      }),
    ).toBe('none');
  });

  it('주자·덱·조부모·목표가 없어도 계산한다', () => {
    const none = overlapFinder(
      { runner: null, supports: [], grandparents: [], gradeOf: () => 'none' },
      index,
    );
    expect(none('20')).toEqual({ kind: 'none', routes: [], useful: false });
  });
});

describe('factorSkillIds', () => {
  it('스킬인 흰 인자만 고른다', () => {
    const catalog = buildFactorCatalog({
      skills: items,
      details: [
        {
          id: 'd1',
          name: '점화＋',
          category: '스킬',
          localized: true,
          verified: true,
          unconditional: false,
          evidence: '',
          hintSkillIds: ['30'],
        },
      ] as never,
      catalog: {
        items: [{ name: '무인도 시나리오', category: '시나리오' }] as never,
        raceNames: ['재팬컵'],
      },
    });
    const names = [
      '스피드',
      '잔디',
      '고유 계승',
      '재팬컵',
      '무인도 시나리오',
      '없는 이름',
      '직선 질주',
      '점화＋',
    ];
    const rows = [...names, '직선 질주'].map((name, i) =>
      classifyFactor(
        { id: String(i), name, stars: 1, reviewed: true, sources: [] },
        catalog,
        NO_GOAL_CONTEXT,
      ),
    );
    expect(factorSkillIds(rows, index)).toEqual(['20', '30']);
  });
});
