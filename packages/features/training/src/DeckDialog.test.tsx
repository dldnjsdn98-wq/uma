// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render as preactRender } from 'preact';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';

vi.mock('@uma/feature-deck/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    deckSelection: signal({
      trainee: '100101',
      mainDeck: ['30010', '30011', null, null, null, null],
      factorDeck: [null, null, null, null, null, null],
    }),
  };
});
vi.mock('@uma/feature-planner/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    plannerTrainings: signal([
      {
        index: 0,
        depth: 0,
        trainee: '100201',
        parents: ['100301', '100401'],
        parentIndividuals: [null, 'ind-9'],
      },
    ]),
  };
});
vi.mock('./state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    activeId: signal(null),
    records: signal([]),
    state: signal({ parentLinks: ['ind-dad', null] }),
    // 여기서는 칸의 카드가 그대로일 때만 쓸 수 있다고 한다
    canLinkPlanned: (id: string, card: string | null) => id === 'ind-9' && card === '100401',
    keepsLink: (_: string, before: string | null, after: string | null) => before === after,
  };
});
// 부모 하나(장거리 3★, 조부모는 모름)
vi.mock('@uma/feature-factors/selectors', () => ({
  factorIndividuals: {
    byId: (id: string) =>
      id === 'ind-dad' || id === 'ind-9'
        ? {
            factors: [{ name: id === 'ind-9' ? '더트' : '장거리', stars: 3, category: 'aptitude' }],
          }
        : undefined,
  },
  factorRaisings: { byId: () => undefined },
}));
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  const d = (krDate: string | null, krEstimated: string | null = null) => ({
    krDate,
    krEstimated,
    jpDate: null,
  });
  return {
    catalog: signal(null),
    tiers: signal(null),
    races: signal([]),
    scenarios: signal([
      {
        id: 'ura',
        nameKo: 'URA',
        aliases: ['URA 파이널즈'],
        order: 1,
        dates: d('2022-06-20'),
        evidence: ['x'],
      },
      {
        id: 'larc',
        nameKo: '개선문',
        aliases: ["프로젝트 L'Arc"],
        order: 6,
        dates: d(null, '2024-12-11'),
        evidence: ['x'],
      },
      {
        id: 'mujinto',
        nameKo: '무인도',
        aliases: [],
        order: 11,
        dates: d('2026-10-16'),
        evidence: ['x'],
      },
      {
        id: 'onsen',
        nameKo: '온천',
        aliases: [],
        order: 12,
        dates: d(null, '2099-02-17'),
        evidence: ['x'],
      },
    ]),
  };
});
vi.mock('@uma/feature-shell/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { includeUnreleased: signal(false) };
});

const { m } = await import('./messages.ts');
const { DeckDialog } = await import('./DeckDialog.tsx');
afterEach(cleanup);

describe('육성 시작: 시나리오 선택지', () => {
  it('출시된 것만 최신이 위, 예전 이름으로 저장된 덱도 그대로 읽히고 고치면 id로 저장', () => {
    const onSave = vi.fn();
    render(
      <DeckDialog
        open
        initial={{
          scenario: "프로젝트 L'Arc",
          trainee: null,
          supports: [null, null, null, null, null, null],
          parents: [null, null],
        }}
        onClose={() => {}}
        onSave={onSave}
      />,
    );
    const select = screen.getByLabelText('시나리오') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['—', '무인도', '개선문', 'URA']);
    expect(select.value).toBe('larc');
    fireEvent.click(screen.getByRole('button', { name: '반영' }));
    expect(onSave.mock.calls[0]![0].scenario).toBe("프로젝트 L'Arc");
    fireEvent.change(select, { target: { value: 'mujinto' } });
    fireEvent.click(screen.getByRole('button', { name: '반영' }));
    expect(onSave.mock.calls[1]![0].scenario).toBe('mujinto');
  });
  it('데이터에 없는 예전 값은 지우지 않고 그대로 보여 준다', () => {
    render(
      <DeckDialog
        open
        initial={{ scenario: '알 수 없는 시나리오', trainee: null, supports: [], parents: [] }}
        onClose={() => {}}
        onSave={() => {}}
      />,
    );
    const select = screen.getByLabelText('시나리오') as HTMLSelectElement;
    expect(select.value).toBe('알 수 없는 시나리오');
  });
});

describe('칸에 넣을 카드 고르기(D88)', () => {
  it('빈 칸을 채우면 다음 빈 칸으로 이어지고, 이미 넣은 카드는 빠진다. 채운 칸을 고치면 닫힌다', async () => {
    const { catalog } = await import('./data.ts');
    const card = (id: string) => ({ id, type: 'wit', rarity: 3, display: { label: id, name: id } });
    const supports = ['30001', '30002', '30003', '30004', '30005', '30006', '30007'].map(card);
    catalog.value = {
      cards: [card('100101')],
      supports,
      card: (id: string) => (id === '100101' ? card(id) : undefined),
      support: (id: string) => supports.find((x) => x.id === id),
    } as never;
    const onSave = vi.fn();
    render(<DeckDialog open initial={null} onClose={() => {}} onSave={onSave} />);
    const options = () => screen.queryAllByRole('option').filter((o) => o.closest('.uma-picker'));
    const pick = (name: string) =>
      fireEvent.click(options().find((o) => o.textContent!.startsWith(name))!);
    fireEvent.click(screen.getByRole('button', { name: '육성마: 고르기' }));
    pick('100101');
    // 육성마 다음은 서포트 1번. 여섯 번만 더 누른다
    expect(screen.getByRole('combobox', { name: m.deck.pickFor('서포트 1번') })).toBeTruthy();
    for (const id of ['30001', '30002', '30003', '30004', '30005']) pick(id);
    expect(options().map((o) => o.textContent!.slice(0, 5))).toEqual(['30006', '30007']);
    pick('30006');
    expect(options()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: '서포트 2번: 30002' }));
    pick('30007');
    expect(options()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: m.deck.save }));
    expect(onSave.mock.calls[0]![0]).toMatchObject({
      trainee: '100101',
      supports: ['30001', '30007', '30003', '30004', '30005', '30006'],
    });
    catalog.value = null;
  });
  it('시나리오는 지난번 것을 채워 짐작으로 넘기고, 직접 고르면 정한 것으로 넘긴다', async () => {
    const { records } = await import('./state.ts');
    const log = [{ kind: 'deck', deck: { scenario: 'mujinto' } }];
    records.value = [{ createdAt: '2026-12-01', log, summary: {} }] as never;
    const onSave = vi.fn();
    render(<DeckDialog open initial={null} onClose={() => {}} onSave={onSave} />);
    const select = screen.getByLabelText<HTMLSelectElement>(m.deck.scenario);
    expect(select.value).toBe('mujinto');
    const save = () => fireEvent.click(screen.getByRole('button', { name: m.deck.save }));
    save();
    expect([onSave.mock.calls[0]![0].scenario, onSave.mock.calls[0]![4]]).toEqual([
      null,
      'mujinto',
    ]);
    fireEvent.change(select, { target: { value: 'ura' } });
    save();
    expect([onSave.mock.calls[1]![0].scenario, onSave.mock.calls[1]![4]]).toEqual(['ura', null]);
    records.value = [];
  });
  it('R 서포트는 맨 뒤에 있고, 검색하면 고를 수 있다(D360)', async () => {
    const { catalog } = await import('./data.ts');
    const support = (id: string, rarity: number, name: string) => ({
      id,
      type: 'guts',
      rarity,
      display: { label: name, name },
    });
    const list = [
      support('10001', 1, '스페셜 위크 [R]'),
      support('30001', 3, '스페셜 위크 [SSR]'),
      support('20001', 2, '사일런스 스즈카 [SR]'),
    ];
    catalog.value = {
      cards: [],
      supports: list,
      card: () => undefined,
      support: (id: string) => list.find((x) => x.id === id),
    } as never;
    render(<DeckDialog open initial={null} onClose={() => {}} onSave={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '서포트 1번: 고르기' }));
    const rows = () => screen.getAllByRole('option').filter((o) => o.closest('.uma-picker'));
    expect(rows().map((o) => o.textContent)).toEqual([
      '스페셜 위크 [SSR]근성',
      '사일런스 스즈카 [SR]근성',
      '스페셜 위크 [R]R · 근성',
    ]);
    fireEvent.input(screen.getByRole('combobox', { name: /서포트 1번/ }), {
      target: { value: '스페셜' },
    });
    expect(rows()).toHaveLength(2);
    fireEvent.click(rows()[1]!);
    expect(screen.getByRole('button', { name: '서포트 1번: 스페셜 위크 [R]' })).toBeTruthy();
    catalog.value = null;
  });
  it('서포트 종류는 한국어, [칸으로 돌아가기]는 칸을 바꾸지 않는다', async () => {
    const { catalog } = await import('./data.ts');
    const support = (id: string, type: string) => ({
      id,
      type,
      rarity: 3,
      display: { label: `카드 ${id}`, name: `카드 ${id}` },
    });
    const list = [support('30001', 'wit'), support('30002', 'friend')];
    catalog.value = {
      cards: [],
      supports: list,
      card: () => undefined,
      support: (id: string) => list.find((x) => x.id === id),
    } as never;
    render(<DeckDialog open initial={null} onClose={() => {}} onSave={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '서포트 1번: 고르기' }));
    const rows = () => [...document.querySelectorAll('.uma-picker [role=option]')];
    expect(rows().map((o) => o.textContent)).toEqual(['카드 30001지능', '카드 30002친구']);
    fireEvent.click(screen.getByRole('button', { name: '칸으로 돌아가기' }));
    expect(rows()).toEqual([]);
    expect(screen.getByRole('button', { name: '서포트 1번: 고르기' })).toBeTruthy();
    catalog.value = null;
  });
});

describe('덱 고치기: 비우기(D239)', () => {
  const full = {
    scenario: 'mujinto',
    trainee: '100101',
    supports: ['30001', '30002', null, null, null, null],
    parents: ['100201', null],
  };
  it('[비우기]한 칸은 빈 채로 나가고, 여는 사이 화면에서 읽은 칸은 지우지 않는다', () => {
    const onSave = vi.fn();
    const at = (initial: typeof full) => (
      <DeckDialog open initial={initial} onClose={() => {}} onSave={onSave} />
    );
    const { rerender } = render(at(full));
    fireEvent.click(screen.getByRole('button', { name: /^서포트 1번/ }));
    fireEvent.click(screen.getByRole('button', { name: m.deck.clear }));
    fireEvent.change(screen.getByLabelText(m.deck.scenario), { target: { value: '' } });
    const seen = {
      ...full,
      supports: ['30001', '30002', '30003', null, null, null],
      parents: ['100201', '100301'],
    };
    rerender(at(seen));
    fireEvent.click(screen.getByRole('button', { name: m.deck.apply }));
    expect(onSave.mock.calls[0]![0]).toEqual({
      scenario: null,
      trainee: '100101',
      supports: [null, '30002', '30003', null, null, null],
      parents: ['100201', '100301'],
    });
  });
});

describe('육성 시작: 덱·가계도에서 불러오기', () => {
  it('출처를 고르면 칸이 채워지고 시작하면 그 덱이 나간다', () => {
    const onSave = vi.fn();
    render(<DeckDialog open initial={null} onClose={() => {}} onSave={onSave} />);
    const select = screen.getByLabelText('불러오기') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['', 'main', 'factor', 'plan:0']);
    fireEvent.change(select, { target: { value: 'main' } });
    fireEvent.change(select, { target: { value: 'plan:0' } });
    fireEvent.click(screen.getByRole('button', { name: '시작' }));
    expect(onSave).toHaveBeenCalledWith(
      {
        scenario: null,
        trainee: '100201',
        supports: ['30010', '30011', null, null, null, null],
        parents: ['100301', '100401'],
      },
      // 가계도에서 부모 칸에 연결해 둔 인자 개체(TRN-09)
      [null, 'ind-9'],
      // 본육성 덱을 불러오면 정한 선택지는 비우고, 가계도는 그대로 둔다(TRN-11)
      [],
      { purpose: 'main', decided: false },
      null,
    );
  });

  it('가계도 뒤에 덱을 불러와도 부모의 개체 연결이 남는다(D247)', () => {
    const onSave = vi.fn();
    render(<DeckDialog open initial={null} onClose={() => {}} onSave={onSave} />);
    const select = screen.getByLabelText('불러오기');
    fireEvent.change(select, { target: { value: 'plan:0' } });
    fireEvent.change(select, { target: { value: 'main' } });
    fireEvent.click(screen.getByRole('button', { name: m.deck.save }));
    expect(onSave.mock.calls[0]![0].parents).toEqual(['100301', '100401']);
    expect(onSave.mock.calls[0]![1]).toEqual([null, 'ind-9']);
  });

  it('열자마자 고른 시나리오가 지워지지 않는다(D155)', async () => {
    const root = document.body.appendChild(document.createElement('div'));
    const onSave = vi.fn();
    const show = (open: boolean) =>
      preactRender(
        <DeckDialog open={open} initial={null} onClose={() => {}} onSave={onSave} />,
        root,
      );
    show(false);
    // act를 거치지 않아 effect가 돌기 전에 고른다
    show(true);
    const select = screen.getByLabelText<HTMLSelectElement>(m.deck.scenario);
    const picked = [...select.options].find((o) => o.value)!.value;
    fireEvent.change(select, { target: { value: picked } });
    await new Promise((r) => setTimeout(r, 200));
    fireEvent.click(screen.getByRole('button', { name: m.deck.save }));
    expect(onSave.mock.calls[0]![0]).toMatchObject({ scenario: picked });
    preactRender(null, root);
    root.remove();
  });
});

describe('육성 목적과 출주표', () => {
  const slot = (turn: number) => ({
    year: Math.floor((turn - 1) / 24) + 1,
    month: Math.floor(((turn - 1) % 24) / 2) + 1,
    half: ((turn - 1) % 2) + 1,
  });
  const race = (id: string, nameKo: string, grade: string, turn: number, distance = 1600) => ({
    id,
    nameKo,
    grade,
    terrain: 'turf',
    distance,
    schedule: [slot(turn)],
  });
  const setup = async () => {
    const data = (await import('./data.ts')) as unknown as Record<
      'catalog' | 'races',
      { value: unknown }
    >;
    const state = (await import('./state.ts')) as unknown as Record<
      'activeId' | 'records',
      { value: unknown }
    >;
    data.races.value = [
      race('1', '벚꽃상', 'G1', 31),
      race('2', '마일 OP', 'OP', 31),
      race('3', '국화상', 'G1', 44, 3000),
    ];
    data.catalog.value = {
      cards: [],
      supports: [],
      card: () => ({
        display: { label: '육성마', name: '육성마' },
        aptitudes: { turf: 7, dirt: 1, short: 1, mile: 7, middle: 7, long: 3 },
      }),
      support: () => undefined,
    };
    const run = (id: string, createdAt: string, trainee: string, raceId: string) => ({
      id,
      createdAt,
      summary: { trainee },
      log: [{ kind: 'race-entries', key: 'm', seq: 1, at: 0, entries: [{ turn: 31, raceId }] }],
    });
    state.records.value = [
      run('now', '2026-12-25', '100101', 'x'),
      run('past', '2026-12-24', '100101', '1'),
      run('other', '2026-12-23', '100201', 'y'),
    ];
    state.activeId.value = 'now';
    return () => {
      data.races.value = [];
      data.catalog.value = null;
      state.records.value = [];
      state.activeId.value = null;
    };
  };
  const deck = {
    scenario: null,
    trainee: '100101',
    supports: [null, null, null, null, null, null],
    parents: [null, null],
  };
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  /** 출주표의 한 턴 */
  const turn = (name: string) => screen.queryByRole('group', { name });
  const boxes = (name: string) =>
    within(turn(name)!)
      .getAllByRole<HTMLInputElement>('checkbox')
      .map((x) => [x.closest('label')!.textContent, x.checked]);
  const press = (race: string) =>
    fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(race) }));

  it('접힌 한 줄에서 열어 턴마다 고른다. 바꾼 것만 넘긴다', async () => {
    const done = await setup();
    const onSave = vi.fn();
    render(<DeckDialog open initial={deck} onClose={() => {}} onSave={onSave} />);
    expect(turn('클래식 4월 전반')).toBeNull();
    click(m.deck.apply);
    expect(onSave.mock.calls[0]![3]).toEqual({});
    click('출주표');
    expect(boxes('클래식 4월 전반')).toEqual([['G1 벚꽃상 잔디 마일', false]]);
    // 장거리는 적성에 맞지 않아 줄이 없다
    expect(turn('클래식 10월 후반')).toBeNull();
    click(m.plan.anyAptitude);
    click(m.plan.minor);
    expect(turn('클래식 10월 후반')).toBeTruthy();
    // 턴마다 하나: 다른 것을 누르면 바뀐다
    press('마일 OP');
    expect(boxes('클래식 4월 전반')).toEqual([
      ['G1 벚꽃상 잔디 마일', false],
      ['OP 마일 OP 잔디 마일', true],
    ]);
    press('벚꽃상');
    expect(boxes('클래식 4월 전반').map((x) => x[1])).toEqual([true, false]);
    expect(screen.getByRole('button', { name: '출주표 1개' })).toBeTruthy();
    click(m.plan.purposes.factor);
    click(m.deck.apply);
    expect(onSave.mock.calls[1]![3]).toEqual({
      purpose: 'factor',
      decided: true,
      entries: [{ turn: 31, raceId: '1' }],
    });
    done();
  });

  it('[보이는 레이스 모두 넣기]는 하나뿐인 턴만 넣고, [비우기]와 함께 되돌린다. 고르면 되돌리기는 사라진다', async () => {
    const done = await setup();
    const onSave = vi.fn();
    render(<DeckDialog open initial={deck} onClose={() => {}} onSave={onSave} />);
    click('출주표');
    click(m.plan.anyAptitude);
    click(m.plan.minor);
    click(m.plan.fill);
    // 4월 전반은 둘이라 남긴다
    expect(screen.getAllByRole('status')[0]!.textContent).toBe(m.plan.filled(1, 1));
    expect(boxes('클래식 4월 전반').some((x) => x[1])).toBe(false);
    expect(boxes('클래식 10월 후반')).toEqual([['G1 국화상 잔디 장거리', true]]);
    click(m.match.undo);
    expect(screen.getByRole('button', { name: '출주표' })).toBeTruthy();
    // 되돌렸으면 바꾼 것이 없다
    click(m.deck.apply);
    expect(onSave.mock.calls[0]![3]).toEqual({});
    press('국화상');
    click(m.deck.clear);
    expect(screen.getAllByRole('status')[0]!.textContent).toBe(m.plan.cleared);
    // 거르기에 맞는 것이 없어 아무것도 넣지 못해도 비우기는 되돌릴 수 있다
    click('더트');
    click(m.plan.fill);
    expect(screen.getAllByRole('status')[0]!.textContent).toBe(m.plan.filled(0, 0));
    click('더트');
    click(m.match.undo);
    expect(screen.getByRole('button', { name: '출주표 1개' })).toBeTruthy();
    click(m.deck.clear);
    press('벚꽃상');
    expect(screen.queryByRole('button', { name: m.match.undo })).toBeNull();
    done();
  });

  it('거르기에 맞지 않는 것을 빼도 줄이 남아 다시 고를 수 있고, 거르기를 바꾸면 비킨다. 이어지는 턴은 알린다', async () => {
    const done = await setup();
    const data = (await import('./data.ts')) as unknown as { races: { value: unknown[] } };
    data.races.value = [
      ...data.races.value,
      race('4', '이어짐 1', 'G2', 41),
      race('5', '이어짐 2', 'G2', 42),
      race('6', '이어짐 3', 'G2', 43),
    ];
    const plan = {
      purpose: null,
      decided: false,
      aptitudes: {},
      entries: [
        { turn: 20, raceId: 'gone' },
        { turn: 44, raceId: '3' },
      ],
    };
    render(<DeckDialog open initial={deck} plan={plan} onClose={() => {}} onSave={() => {}} />);
    click('출주표 2개');
    // 자료에 없는 레이스도 그대로 있다
    expect(boxes('주니어 10월 후반')).toEqual([[m.plan.unknownRace, true]]);
    press('국화상');
    expect(boxes('클래식 10월 후반')).toEqual([['G1 국화상 잔디 장거리', false]]);
    // 뺀 뒤 남겨 둔 줄은 거르기에 맞지 않으면 넣지 않는다
    click(m.plan.fill);
    expect(boxes('클래식 10월 후반')).toEqual([['G1 국화상 잔디 장거리', false]]);
    click(m.match.undo);
    press('국화상');
    for (const x of ['이어짐 1', '이어짐 2', '이어짐 3']) press(x);
    expect(screen.getAllByRole('status')[1]!.textContent).toContain(
      m.plan.inRow('클래식 9월 전반', 4),
    );
    press('국화상');
    expect(screen.getAllByRole('status')[1]!.textContent).toBe('');
    click('G2');
    expect(turn('클래식 10월 후반')).toBeNull();
    expect(boxes('주니어 10월 후반')).toEqual([[m.plan.unknownRace, true]]);
    done();
  });

  it('적성: 연결한 부모로 계산한 값을 보이고, 고친 값으로 출주표 목록을 거른다(T25)', async () => {
    const done = await setup();
    const onSave = vi.fn();
    render(<DeckDialog open initial={deck} onClose={() => {}} onSave={onSave} />);
    click(m.aptitude.title(0));
    const long = screen.getByLabelText<HTMLSelectElement>(m.aptitude.names.long);
    const mile = screen.getByLabelText<HTMLSelectElement>(m.aptitude.names.mile);
    expect(long.options[0]!.textContent).toBe(m.aptitude.auto('D', 'least'));
    expect(mile.options[0]!.textContent).toBe('A');
    click('출주표');
    expect(turn('클래식 10월 후반')).toBeNull();
    fireEvent.change(long, { target: { value: '7' } });
    expect(screen.getByRole('button', { name: m.aptitude.title(1) })).toBeTruthy();
    expect(turn('클래식 10월 후반')).toBeTruthy();
    click(m.deck.apply);
    expect(onSave.mock.calls[0]![3]).toEqual({ aptitudes: { long: 7 } });
    fireEvent.change(long, { target: { value: '' } });
    expect(turn('클래식 10월 후반')).toBeNull();
    done();
  });

  it('적성: 부모 카드를 바꾸면 저장할 때 풀릴 연결은 셈하지 않는다(D411)', async () => {
    const done = await setup();
    const same = { ...deck, parents: ['100301', null] };
    render(<DeckDialog open initial={same as never} onClose={() => {}} onSave={() => {}} />);
    click(m.aptitude.title(0));
    const long = () =>
      screen.getByLabelText<HTMLSelectElement>(m.aptitude.names.long).options[0]!.textContent;
    expect(long()).toBe(m.aptitude.auto('D', 'least'));
    click(/^부모 1번/);
    click(m.deck.clear);
    expect(long()).not.toBe(m.aptitude.auto('D', 'least'));
    done();
  });

  it('적성: 가계도에서 불러온 연결은 저장할 때 쓰는 것만 셈한다(T25)', async () => {
    const done = await setup();
    render(<DeckDialog open initial={null} onClose={() => {}} onSave={() => {}} />);
    fireEvent.change(screen.getByLabelText('불러오기'), { target: { value: 'plan:0' } });
    click(m.aptitude.title(0));
    const dirt = () =>
      screen.getByLabelText<HTMLSelectElement>(m.aptitude.names.dirt).options[0]!.textContent;
    expect(dirt()).toBe(m.aptitude.auto('F', 'least'));
    // 쓸 수 없는 연결은 저장하지 않으므로 셈하지도 않는다
    click(/^부모 2번/);
    click(m.deck.clear);
    expect(dirt()).toBe('G');
    done();
  });

  it('같은 육성마의 지난 출주표를 불러온다. 지금 육성의 것은 아니다', async () => {
    const done = await setup();
    const onSave = vi.fn();
    render(<DeckDialog open initial={deck} onClose={() => {}} onSave={onSave} />);
    click('출주표');
    click(m.plan.loadPast);
    click(m.deck.apply);
    expect(onSave.mock.calls[0]![3]).toEqual({ entries: [{ turn: 31, raceId: '1' }] });
    done();
  });

  it('덱을 불러오면 그 덱의 목적이 골라지고, 바꾸거나 풀 수 있다', () => {
    const onSave = vi.fn();
    const plan = { purpose: null, entries: [], aptitudes: {}, decided: false };
    render(<DeckDialog open initial={deck} plan={plan} onClose={() => {}} onSave={onSave} />);
    const load = (value: string) =>
      fireEvent.change(screen.getByLabelText('불러오기'), { target: { value } });
    const on = () =>
      (['main', 'factor'] as const).filter(
        (p) =>
          screen.getByRole('button', { name: m.plan.purposes[p] }).getAttribute('aria-pressed') ===
          'true',
      );
    expect(on()).toEqual([]);
    load('main');
    expect(on()).toEqual(['main']);
    load('factor');
    expect(on()).toEqual(['factor']);
    load('plan:0');
    expect(on()).toEqual(['factor']);
    click(m.plan.purposes.main);
    expect(on()).toEqual(['main']);
    // 사용자가 고른 것은 덱을 불러와도 그대로다. 풀면 다시 덱을 따른다
    load('factor');
    expect(on()).toEqual(['main']);
    click(m.plan.purposes.main);
    load('factor');
    expect(on()).toEqual(['factor']);
    click(m.plan.purposes.factor);
    click(m.deck.apply);
    expect(onSave.mock.calls[0]![3]).toEqual({});
  });
});
