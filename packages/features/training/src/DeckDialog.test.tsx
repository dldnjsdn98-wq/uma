// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render as preactRender } from 'preact';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';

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
