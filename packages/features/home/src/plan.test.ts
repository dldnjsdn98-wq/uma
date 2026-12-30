import { describe, expect, it } from 'vitest';
import { homePlan, parentsLeft, shortCompetition, type GoalInfo, type HomeInput } from './plan.ts';

const goal: GoalInfo = { short: '1월 챔미', start: '2027-01-11', estimated: false, ended: false };
/** 모두 마친 상태 */
const known: HomeInput = {
  today: '2026-12-30',
  now: Date.parse('2026-12-30T03:00:00Z'),
  goal,
  hasOwnership: true,
  mainDeck: true,
  factorDeck: true,
  planner: { steps: 3, parentsLeft: 0 },
  individuals: 5,
  recent: ['스페셜 위크', '사일런스 스즈카'],
  run: null,
  canTrain: false,
  waited: false,
};
const plan = (over: Partial<HomeInput>) => homePlan({ ...known, ...over })!;
const states = (over: Partial<HomeInput>) => plan(over).steps?.map((s) => s.state);
const rows = (over: Partial<HomeInput>) => plan(over).rows.map((r) => r.id);

describe('홈: 제목과 주요 버튼', () => {
  it('처음 켜면 목표부터. 나머지는 보유와 인자 평가', () => {
    const p = plan({
      goal: null,
      hasOwnership: false,
      mainDeck: false,
      factorDeck: false,
      planner: { steps: 0, parentsLeft: 0 },
      individuals: 0,
      recent: [],
    });
    expect(p.title).toBe('나갈 대회나 레이스를\n먼저 정해요');
    expect(p.action).toEqual({ label: '목표 정하기', to: '/goal?new=1' });
    expect(p.steps?.map((s) => s.state)).toEqual(['now', 'todo', 'todo', 'todo']);
    expect(p.rows.map((r) => r.id)).toEqual(['collection', 'factors']);
  });

  it('준비 단계마다 지금 할 차례를 말하고, 버튼은 그 화면으로 간다', () => {
    const at = (over: Partial<HomeInput>) => {
      const p = plan(over);
      return [p.title, p.action.label, p.action.to, p.steps?.map((s) => s.state).join(' ')];
    };
    expect(at({ mainDeck: false, factorDeck: false })).toEqual([
      '1월 챔미까지 12일,\n본육성 덱을 짤 차례예요',
      '본육성 덱 짜기',
      '/deck/main',
      'done now todo done',
    ]);
    expect(at({ factorDeck: false })).toEqual([
      '1월 챔미까지 12일,\n인자작 덱을 고를 차례예요',
      '인자작 덱 고르기',
      '/deck/factor',
      'done done now done',
    ]);
    expect(at({ planner: { steps: 2, parentsLeft: 2 } })).toEqual([
      '1월 챔미까지 12일,\n인자작이 2명 남았어요',
      '가계도 보기',
      '/planner',
      'done done done now',
    ]);
    expect(at({ planner: { steps: 0, parentsLeft: 0 }, individuals: 0 })).toEqual([
      '1월 챔미까지 12일,\n키운 개체의 인자를 넣을 차례예요',
      '인자 넣기',
      '/factors',
      'done done done now',
    ]);
  });

  it('모두 마쳤으면 그렇게 말하고, 육성 도우미가 있으면 그리로 보낸다', () => {
    expect(plan({}).title).toBe('1월 챔미까지 12일,\n준비를 모두 마쳤어요');
    expect(plan({}).action).toEqual({ label: '주자 점검하기', to: '/runners' });
    expect(plan({ canTrain: true }).action).toEqual({ label: '육성 도우미 열기', to: '/training' });
    expect(states({})).toEqual(['done', 'done', 'done', 'done']);
  });

  it('예상 날짜는 "쯤"을 붙이고, 열리는 중이면 남은 날을 세지 않으며, 대회가 아니면 날짜를 말하지 않는다', () => {
    const title = (g: Partial<GoalInfo>, today = known.today) =>
      plan({ goal: { ...goal, ...g }, today, mainDeck: false }).title.split('\n')[0];
    expect(title({ estimated: true })).toBe('1월 챔미까지 12일쯤,');
    expect(title({}, '2027-01-10')).toBe('1월 챔미까지 1일,');
    expect(title({}, '2027-01-11')).toBe('1월 챔미 기간이에요,');
    expect(title({}, '2027-01-13')).toBe('1월 챔미 기간이에요,');
    expect(title({ short: null, start: null })).toBe('본육성 덱을 짤 차례예요');
  });

  it('목표 대회가 끝났으면 다음 목표가 먼저이고, 끝난 목표의 덱·인자작은 권하지 않는다', () => {
    const p = plan({
      goal: { ...goal, short: '11월 챔미', ended: true },
      hasOwnership: false,
      mainDeck: false,
      factorDeck: false,
      planner: { steps: 2, parentsLeft: 2 },
      individuals: 0,
    });
    expect(p.title).toBe('11월 챔미가 끝났어요,\n다음 목표를 정해요');
    expect(p.action).toEqual({ label: '다음 목표 정하기', to: '/goal?new=1' });
    expect(p.steps?.[0]?.state).toBe('now');
    expect(p.rows.map((r) => r.id)).toEqual(['collection', 'factors']);
    expect(plan({ goal: { ...goal, short: '신인전', ended: true } }).title).toContain('신인전이');
  });
});

describe('홈: 아직 모르는 값', () => {
  it('목표나 지금 할 차례를 정할 값을 모르면 기다린다(떴다가 바뀌지 않게)', () => {
    expect(homePlan({ ...known, goal: 'loading' })).toBeNull();
    expect(homePlan({ ...known, mainDeck: null })).toBeNull();
    expect(homePlan({ ...known, factorDeck: null })).toBeNull();
    expect(
      homePlan({ ...known, planner: { steps: 0, parentsLeft: 0 }, individuals: null }),
    ).toBeNull();
    expect(homePlan({ ...known, canTrain: true, run: undefined })).toBeNull();
  });

  it('오래 기다려도 읽지 못한 값은 없는 것과 아직으로 보고, 목표는 끝까지 기다린다', () => {
    const waited = { ...known, waited: true };
    expect(homePlan({ ...waited, canTrain: true, run: undefined })).toEqual(
      homePlan({ ...known, canTrain: true, run: null }),
    );
    expect(homePlan({ ...waited, mainDeck: null })).toEqual(
      homePlan({ ...known, mainDeck: false }),
    );
    expect(homePlan({ ...waited, goal: 'loading' })).toBeNull();
  });

  it('지금 할 차례보다 뒤의 값을 모르면 마쳤다고 하지 않고 "아직"으로 둔다', () => {
    expect(
      states({
        mainDeck: false,
        factorDeck: null,
        planner: { steps: 0, parentsLeft: 0 },
        individuals: null,
      }),
    ).toEqual(['done', 'now', 'todo', 'todo']);
  });

  it('모르는 보유·개체 수로 할 일을 만들지 않는다', () => {
    expect(rows({ hasOwnership: null, individuals: null, recent: [] })).toEqual([]);
  });
});

describe('홈: 나머지 행', () => {
  it('최근 개체와 개체 수는 인자 평가 행에 남긴다', () => {
    expect(plan({}).rows).toEqual([
      {
        id: 'individuals',
        label: '인자 평가',
        description: '최근 스페셜 위크, 사일런스 스즈카',
        meta: '5개',
        to: '/factors',
      },
    ]);
  });

  it('덱을 짤 차례여도 남은 인자작은 행으로 알리고, 제목이 이미 말한 것은 되풀이하지 않는다', () => {
    const planner = { steps: 2, parentsLeft: 2 };
    expect(rows({ mainDeck: false, planner })).toEqual(['breed', 'individuals']);
    expect(rows({ planner })).toEqual(['individuals']);
    expect(rows({ planner: { steps: 0, parentsLeft: 0 }, individuals: 0, recent: [] })).toEqual([]);
  });
});

describe('홈: 하던 육성', () => {
  const run = { turn: 40, updatedAt: known.now - 60_000 };

  it('이틀 안에 하던 육성이 있으면 그것이 먼저이고, 다음 할 일은 첫 행으로 남는다', () => {
    const p = plan({ canTrain: true, run, mainDeck: false });
    expect(p.title).toBe('하던 육성이 있어요,\n클래식 8월 후반까지 왔어요');
    expect(p.action).toEqual({ label: '육성 이어 가기', to: '/training' });
    expect(p.steps).toBeUndefined();
    expect(p.rows[0]).toEqual({
      id: 'next',
      label: '본육성 덱 짜기',
      to: '/deck/main',
      description: '1월 챔미까지 12일',
    });
  });

  it('이틀이 지났거나 육성 도우미가 없는 웹판이면 보통의 다음 할 일을 말한다', () => {
    const old = { ...run, updatedAt: known.now - 2 * 24 * 60 * 60 * 1000 - 1 };
    for (const p of [plan({ canTrain: true, run: old }), plan({ canTrain: false, run })])
      expect(p.title).toBe('1월 챔미까지 12일,\n준비를 모두 마쳤어요');
  });
});

it('대회 이름을 제목에 넣을 만큼 줄인다', () => {
  expect(shortCompetition('1월 챔피언스 미팅 CLASSIC (예상)')).toBe('1월 챔미');
  expect(shortCompetition('12월 리그 오브 히어로스')).toBe('12월 리그');
  expect(shortCompetition('새 대회 (예상)')).toBe('새 대회');
});

it('남은 인자작: 카드를 넣었지만 인자 평가 개체를 잇지 않은 부모 칸 수', () => {
  expect(
    parentsLeft([
      { parents: ['a', 'b'], parentIndividuals: ['x', null] },
      { parents: ['c', null], parentIndividuals: [null, null] },
    ]),
  ).toBe(2);
});
