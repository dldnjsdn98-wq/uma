// @vitest-environment jsdom
/** 덱 화면 탭의 동작 고정: 무엇을 보여 주고, 누르면 무엇을 저장하는지 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';

vi.mock('@uma/feature-goal/selectors', async (original) => ({
  ...(await original<object>()),
  goalList: { value: [{ id: 'g', name: '목표', active: true }] },
}));
import { deckState } from './actions.ts';
import { CompareTab } from './CompareTab.tsx';
import { FactorTab } from './FactorTab.tsx';
import { ctxOf } from './fixture.test-util.ts';
import deck from './index.ts';
import { MainTab } from './MainTab.tsx';
import { computeDesign, type DesignContext } from './model.ts';
import { PerfTab } from './PerfTab.tsx';
import { SlotDrawer } from './SlotDrawer.tsx';
import { deckTab, openCases } from './view.ts';
import { DEFAULT_DECK_STATE, setSlot } from './store.ts';

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([deck]));
  await deckState.reload();
});
afterAll(() => stop());
beforeEach(() => deckState.set(structuredClone(DEFAULT_DECK_STATE)));
afterEach(cleanup);

const saved = () => deckState.value.value;
const click = (el: HTMLElement) =>
  act(async () => {
    fireEvent.click(el);
    await new Promise((r) => setTimeout(r, 0));
  });
const button = (name: string | RegExp) => screen.getByRole('button', { name });

/** 저장 상태가 바뀔 때마다 다시 계산해 그린다(실제 페이지와 같은 흐름) */
function Page({
  tab,
  over,
}: {
  tab: 'factor' | 'main' | 'compare';
  over?: Partial<DesignContext>;
}) {
  const ctx = { ...ctxOf(saved()), ...over };
  if (tab === 'main') return <MainTab ctx={ctx} />;
  const design = computeDesign(ctx);
  return tab === 'factor' ? (
    <FactorTab ctx={ctx} design={design} />
  ) : (
    <CompareTab ctx={ctx} design={design} />
  );
}

describe('인자작 덱 탭', () => {
  it('몇 개를 챙기는지와 카드 6칸을 먼저 보이고, 카드별 스킬과 따로 챙길 스킬은 펼쳐야 보인다(B3)', async () => {
    render(<Page tab="factor" />);
    const cards = screen.getByRole('list', { name: /^추천 덱/ });
    expect(within(cards).getAllByRole('listitem')).toHaveLength(6);
    expect(within(cards).getAllByRole('button', { name: /스킬 1개/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      '핵심 스킬 4개 중\n3개를 챙길 수 있어요',
    );
    expect(screen.queryByText('스킬4')).toBeNull();
    await click(button('따로 챙길 스킬 1개'));
    expect(screen.getByText('스킬4')).toBeTruthy();
    expect(screen.queryByText('훈련 힌트')).toBeNull();
    await click(button('챙기는 스킬 3개'));
    expect(screen.getAllByText('훈련 힌트').length).toBeGreaterThan(0);
    await click(button('카드별 스킬'));
    expect(screen.getByRole('group', { name: '카드별 스킬' })).toBeTruthy();
  });

  it('대상이 없으면 [대상 고르기]가 대상 검색 칸으로 초점을 옮긴다', async () => {
    render(<Page tab="factor" />);
    await click(button('카드별 스킬'));
    await click(button('대상 고르기'));
    expect(document.activeElement).toBe(
      screen.getByLabelText('인자작 대상', { selector: 'input' }),
    );
  });

  it('뺀 스킬이 있을 때만 자리를 두고, 하나씩이나 모두 다시 넣는다(FAC-12)', async () => {
    const view = render(<Page tab="factor" />);
    expect(screen.queryByRole('button', { name: /^뺀 스킬/ })).toBeNull();
    const goalId = ctxOf(saved()).profile.goal.id;
    // 2는 직접 담은 챙길 스킬이기도 하다: 덱에서는 빠져도 담은 것은 그대로다
    await deckState.set({
      ...DEFAULT_DECK_STATE,
      excluded: ['3'],
      required: ['2'],
      factorExcluded: { [goalId]: ['1', '2'] },
    });
    view.rerender(<Page tab="factor" />);
    expect(screen.queryByRole('region', { name: '필수 스킬' })).toBeNull();
    await click(button('뺀 스킬 3개'));
    await click(button('스킬1 다시 넣기'));
    expect(saved()).toMatchObject({
      excluded: ['3'],
      required: ['2'],
      factorExcluded: { [goalId]: ['2'] },
    });
    view.rerender(<Page tab="factor" />);
    await click(button('모두 다시 넣기'));
    expect(saved()).toMatchObject({ excluded: [], required: ['2'], factorExcluded: {} });
    view.rerender(<Page tab="factor" />);
    expect(screen.queryByRole('button', { name: /^뺀 스킬/ })).toBeNull();
  });

  it('같은 계열을 따로 뺐어도 하나를 다시 넣으면 계열이 함께 돌아온다(FAC-12)', async () => {
    const { data } = ctxOf(DEFAULT_DECK_STATE);
    const family = (id: string) => (id === '1' || id === '2' ? ['1', '2'] : [id]);
    await deckState.set({ ...DEFAULT_DECK_STATE, factorExcluded: { g: ['1', '2', '4'] } });
    const index = { ...data.index, family };
    render(<Page tab="factor" over={{ data: { ...data, index } }} />);
    await click(button('뺀 스킬 3개'));
    await click(button('스킬1 다시 넣기'));
    expect(saved().factorExcluded).toEqual({ g: ['4'] });
  });

  it('다른 기능이 스킬을 넘기면 카드 찾기를 한 번 펼치고, 접을 수 있다(deck.wantSkills)', async () => {
    const title = '챙길 스킬로 카드 찾기';
    const view = render(<Page tab="factor" />);
    expect(button(title).getAttribute('aria-expanded')).toBe('false');
    await act(() => void (openCases.value = true));
    expect(button(title).getAttribute('aria-expanded')).toBe('true');
    expect(openCases.value).toBe(false);
    await click(button(title));
    expect(button(title).getAttribute('aria-expanded')).toBe('false');
    view.unmount();
  });

  it('고른 인자작 대상의 이름을 보이고, 비우면 계획도 함께 지운다(D123)', async () => {
    const plan = { cardId: '100101', targetSkills: ['2'] };
    await deckState.set({ ...DEFAULT_DECK_STATE, trainee: '100101', plan });
    const view = render(<Page tab="factor" />);
    const name = ctxOf(saved()).data.catalog.card('100101')!.display.label;
    const current = within(screen.getByRole('group', { name: '인자작 대상' }));
    expect(current.getByText(name)).toBeTruthy();
    await click(current.getByRole('button', { name: '비우기' }));
    expect(saved()).toMatchObject({ trainee: null, plan: null });
    view.rerender(<Page tab="factor" />);
    expect(screen.queryByRole('group', { name: '인자작 대상' })).toBeNull();
  });

  it('확보율 요약과 못 얻는 목표 스킬(필수는 따로)', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE, required: ['4'] });
    render(<Page tab="factor" />);
    const required = screen.getByRole('region', { name: '필수 스킬' });
    expect(within(required).getByText('스킬4')).toBeTruthy();
    expect(within(required).getAllByText('경로 미확인').length).toBeGreaterThan(0);
    await click(button('따로 챙길 스킬 0개'));
    // 필수가 남았는데 모두 챙긴다고 하지 않는다
    expect(screen.queryByText('이 덱으로 모두 챙길 수 있어요')).toBeNull();
    expect(screen.getByText('챙기지 못한 필수 1개는 아래 필수 스킬에 있어요')).toBeTruthy();
    await click(button(/^덱 점수/));
    expect(screen.getByText('필수로 정한 1개 중 0개를 챙겨요')).toBeTruthy();
  });

  it('계승 고유 스킬은 상위 스킬이 아니라 계승으로 보이고, 부모로 둘 카드를 알려 준다(D121)', async () => {
    const { data } = ctxOf(DEFAULT_DECK_STATE);
    const base = data.index.byId('9') ?? data.index.all[0]!;
    const skill = { ...base, id: '900001', name: '계승 고유', factorEligible: false };
    const inherited = {
      ...skill,
      inherited: true,
      kind: 'inherited' as const,
      parents: ['100001'],
    };
    const [first, ...rest] = data.catalog.cards;
    const cards = [{ ...first!, skills: { ...first!.skills, unique: ['100001'] } }, ...rest];
    const over = {
      ...data,
      catalog: { ...data.catalog, cards },
      index: {
        ...data.index,
        byId: (id: string) => (id === '900001' ? inherited : data.index.byId(id)),
      },
    };
    await deckState.set({ ...DEFAULT_DECK_STATE, required: ['900001'] });
    render(<Page tab="factor" over={{ data: over }} />);
    const required = within(screen.getByRole('region', { name: '필수 스킬' }));
    expect(required.getByText('계승 고유')).toBeTruthy();
    expect(required.queryByText('상위 스킬')).toBeNull();
    await click(required.getByRole('button', { name: /^계승/ }));
    const help = screen.getAllByRole('tooltip').map((t) => t.textContent);
    expect(help.join()).toContain('부모로 계승해야 얻어요');
    expect(help.join()).toContain(first!.display.label);

    // '미출시 항목 포함'을 끄면 아직 나오지 않은 카드는 부모 후보로 보이지 않는다(D223)
    cleanup();
    const dates = { krDate: null, krEstimated: '2999-01-01', jpDate: '2026-01-01' };
    const later = { ...over.catalog, cards: [{ ...cards[0]!, dates }, ...rest] };
    const show = async (includeUpcoming: boolean) => {
      render(<Page tab="factor" over={{ data: { ...over, catalog: later }, includeUpcoming }} />);
      const line = within(screen.getByRole('region', { name: '필수 스킬' }));
      await click(line.getByRole('button', { name: /^계승/ }));
      const text = screen.getAllByRole('tooltip').map((t) => t.textContent);
      cleanup();
      return text.join();
    };
    expect(await show(false)).toMatch(/부모로 계승해야 얻어요$/);
    expect(await show(true)).toContain(first!.display.label);
  });

  it('필수 스킬이 많으면 접어 둔다', async () => {
    const required = ['1', '2', '3', '4', '8', '9'];
    await deckState.set({ ...DEFAULT_DECK_STATE, required });
    render(<Page tab="factor" />);
    expect(screen.queryByRole('region', { name: '필수 스킬' })).toBeNull();
    expect(button('필수 스킬 6개').getAttribute('aria-expanded')).toBe('false');
  });

  it('덱 카드를 누르면 상세가 열리고, 고정하면 그 칸에 저장하고 표시한다', async () => {
    render(<Page tab="factor" />);
    await click(button(/서포트30001/));
    const drawer = screen.getByRole('dialog', { name: /서포트30001/ });
    await click(within(drawer).getByRole('button', { name: '이 칸에 고정' }));
    expect(saved().locked.filter(Boolean)).toEqual(['30001']);
    await click(within(drawer).getByRole('button', { name: '고정 해제' }));
    expect(saved().locked.every((x) => x === null)).toBe(true);
  });

  it('성능 기준·수완가를 바꾸면 저장한다', async () => {
    render(<Page tab="factor" />);
    await click(button('고급'));
    await click(screen.getByText('풀돌', { selector: 'button, button *, label, label *' }));
    await click(screen.getByRole('switch', { name: '수완가' }));
    expect(saved()).toMatchObject({ basis: 'max', shrewd: true });
  });

  it('가계도 계획은 해제할 수 있고 대상은 남는다', async () => {
    const plan = { cardId: '100101', targetSkills: ['2'] };
    await deckState.set({ ...DEFAULT_DECK_STATE, trainee: '100101', plan });
    render(<Page tab="factor" />);
    await click(button('계획 해제'));
    expect(saved()).toMatchObject({ trainee: '100101', plan: null });
  });

  it('고급: 비중은 0~100으로 자르고, 고정·덮어쓰기를 한 번에 푼다', async () => {
    await deckState.set({
      ...DEFAULT_DECK_STATE,
      locked: setSlot(DEFAULT_DECK_STATE.locked, 0, '30001'),
      required: ['1'],
      bookmarked: ['2'],
      excluded: ['3'],
    });
    render(<Page tab="factor" />);
    await click(button('고급'));
    await act(async () => {
      const input = screen.getByLabelText('Pt 보조', { selector: 'input' });
      fireEvent.input(input, { target: { value: '250' } });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(saved().weights).toEqual({ skill: 40, hint: 20, pt: 100, training: 15 });
    expect(screen.getByText('덮어쓰기 3개')).toBeTruthy();
    await click(button('고정 해제'));
    await click(button('덮어쓰기 해제'));
    expect(saved()).toMatchObject({ required: [], bookmarked: [], excluded: [] });
    expect(saved().locked.every((x) => x === null)).toBe(true);
  });
});

describe('카드 상세의 고정 칸', () => {
  const open = (cardId: string, locked = DEFAULT_DECK_STATE.locked) => {
    const ctx = ctxOf({ ...saved(), locked });
    // 덱에 든 카드가 아니어야 칸을 고르게 된다
    const design = { ...computeDesign(ctx), slots: [null, null, null, null, null, null] };
    return render(<SlotDrawer ctx={ctx} design={design} cardId={cardId} onClose={() => {}} />);
  };
  it('덱 밖 보유 카드는 고른 칸에, 처음 값은 6번(대여)', async () => {
    open('30001');
    const select = screen.getByLabelText('이 칸에 고정', { selector: 'select' });
    expect((select as HTMLSelectElement).value).toBe('5');
    await act(() => void fireEvent.change(select, { target: { value: '2' } }));
    await click(button('이 칸에 고정'));
    expect(saved().locked).toEqual([null, null, '30001', null, null, null]);
  });
  it('미보유 카드는 6번(대여)만 고를 수 있다', async () => {
    open('30003');
    const select = screen.getByLabelText('이 칸에 고정', { selector: 'select' });
    expect([...(select as HTMLSelectElement).options].map((o) => o.value)).toEqual(['5']);
    // 화면 글자와 같은 말을 툴팁으로 되풀이하지 않는다(D62)
    expect(screen.getAllByText('미보유(풀돌로 계산)')).toHaveLength(1);
    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull();
    await click(button('이 칸에 고정'));
    expect(saved().locked[5]).toBe('30003');
  });
});

describe('추천 덱 그림의 돌파', () => {
  it('입력하지 않은 카드는 0돌이 아니라 미입력으로 표시하고, 풀돌 기준이면 풀돌이다', async () => {
    const draw = async (basis: 'mine' | 'max') => {
      const base = ctxOf({ ...saved(), basis });
      const ctx = { ...base, ownership: { hasSupport: () => true, supportLB: () => null } };
      const design = computeDesign(ctx);
      // 세 카드 모두 보유 칸으로 두고, 마지막은 대여로 본다
      const rows = design.slots.filter((x) => x !== null);
      const slots = rows.map((row, i) => {
        const rental = i === rows.length - 1;
        return { ...row, rental, step: rental || basis === 'max' ? 4 : 0 } as typeof row;
      });
      render(<FactorTab ctx={ctx} design={{ ...design, slots }} />);
      await click(button('카드별 스킬'));
      return within(screen.getByRole('group', { name: /^카드별 스킬/ }))
        .getAllByRole('img', { name: /^돌파 미입력$|^\d돌파$/ })
        .map((x) => x.getAttribute('aria-label'));
    };
    const mine = ['돌파 미입력', '돌파 미입력', '4돌파'];
    expect(await draw('mine')).toEqual(mine);
    cleanup();
    const max = ['4돌파', '4돌파', '4돌파'];
    expect(await draw('max')).toEqual(max);
  });
});

describe('카드 상세의 돌파', () => {
  const shown = (basis: 'mine' | 'max', over: { rental?: boolean; lb?: 1 | null } = {}) => {
    const { rental = false, lb = null } = over;
    const base = ctxOf({ ...saved(), basis });
    const ctx = { ...base, ownership: { hasSupport: () => true, supportLB: () => lb } };
    const design = computeDesign(ctx);
    const slots = design.slots.map(
      (s) => s && ({ ...s, rental, step: rental || basis === 'max' ? 4 : (lb ?? 0) } as typeof s),
    );
    render(
      <SlotDrawer ctx={ctx} design={{ ...design, slots }} cardId="30001" onClose={() => {}} />,
    );
    const dd = screen.getByText('돌파', { selector: 'dt' }).nextElementSibling!;
    const mark = screen
      .getByRole('img', { name: /^돌파 미입력$|돌파$/ })
      .getAttribute('aria-label');
    return [dd.textContent, mark];
  };
  it('입력하지 않은 돌파는 미입력으로, 계산에 쓴 돌파를 함께 보여 준다(D50)', () => {
    expect(shown('mine')).toEqual(['미입력, 0돌로 계산', '돌파 미입력']);
  });
  it('입력한 돌파, 풀돌 기준, 대여 칸은 그대로다', () => {
    expect(shown('mine', { lb: 1 })).toEqual(['1돌', '1돌파']);
    cleanup();
    expect(shown('max')).toEqual(['풀돌', '4돌파']);
    cleanup();
    expect(shown('mine', { rental: true })).toEqual(['풀돌', '4돌파']);
  });
});

describe('본육성 덱 탭', () => {
  /** 칸 선택기에 나오는 카드 */
  const optionsOf = async (label: string) => {
    await click(button(new RegExp(`^${label[0]}번 `)));
    const input = screen.getByRole('combobox', { name: label });
    await act(() => void fireEvent.keyDown(input, { key: 'ArrowDown' }));
    const names = screen.queryAllByRole('option').map((o) => o.textContent);
    await act(() => void fireEvent.keyDown(input, { key: 'Escape' }));
    return names;
  };
  it('1~5번은 보유 카드만, 6번은 전체. [대여 칸도 보유만]이면 6번도 보유만', async () => {
    render(<Page tab="main" />);
    expect(await optionsOf('1번')).toHaveLength(2);
    expect(await optionsOf('6번 대여')).toHaveLength(3);
    await click(screen.getByRole('switch', { name: '대여 칸도 보유만' }));
    expect(await optionsOf('6번 대여')).toHaveLength(2);
  });
  it('유형·등급 필터로 후보를 좁히고, 다시 누르면 푼다', async () => {
    render(<Page tab="main" />);
    await click(button('근성'));
    expect(await optionsOf('6번 대여')).toHaveLength(0);
    await click(button('근성'));
    await click(button('SR'));
    expect(await optionsOf('6번 대여')).toHaveLength(0);
    await click(button('SSR'));
    expect(await optionsOf('6번 대여')).toHaveLength(3);
  });
  it('큰 단추: 카드를 넣었으면 인자작 덱으로 보내고, 비었는데 공략 편성이 없으면 두지 않는다', async () => {
    const view = render(<Page tab="main" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('골라 주세요');
    expect(screen.queryByRole('button', { name: '인자작 덱 고르기' })).toBeNull();
    expect(screen.queryByRole('button', { name: '공략 편성으로 채우기' })).toBeNull();
    await deckState.set({
      ...DEFAULT_DECK_STATE,
      mainDeck: ['30001', null, null, null, null, null],
    });
    view.rerender(<Page tab="main" />);
    deckTab.value = 'main';
    await click(button('인자작 덱 고르기'));
    expect(deckTab.value).toBe('factor');
  });
  it('비우기는 그 칸만 비우고, 규칙에 어긋난 칸은 경고한다', async () => {
    const mainDeck = ['30001', '30003', null, null, null, null];
    await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck });
    render(<Page tab="main" />);
    expect(screen.getByText(/^2번은 보유 카드만/)).toBeTruthy();
    await click(button(/^2번 서포트30003.*미보유/));
    await click(button('비우기'));
    expect(saved().mainDeck).toEqual(['30001', null, null, null, null, null]);
  });
});

describe('인자 비교 탭', () => {
  it('경로를 카드 이름과 함께 보여 주고, 필수·북마크를 저장한다', async () => {
    await deckState.set({
      ...DEFAULT_DECK_STATE,
      mainDeck: ['30002', null, null, null, null, null],
      skipMain: false,
    });
    render(<Page tab="compare" />);
    expect(screen.getAllByText('서포트30001 힌트').length).toBeGreaterThan(0);
    expect(screen.getByText('본육성 중복')).toBeTruthy();
    await click(screen.getByLabelText('스킬1 필수'));
    await click(screen.getByLabelText('스킬2 북마크'));
    expect(saved()).toMatchObject({ required: ['1'], bookmarked: ['2'] });
  });
  it('스킬 도감에서 정한 필수·북마크는 여기서 못 바꾼다', () => {
    const over = { skillRequired: new Set(['1']), skillBookmarks: new Set(['2']) };
    render(<Page tab="compare" over={over} />);
    expect((screen.getByLabelText('스킬1 필수') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('스킬2 북마크') as HTMLInputElement).disabled).toBe(true);
  });
  it('충돌 이유는 표 위에 한 번씩, 지금 보이는 줄에 있는 것만 적는다(D63)', async () => {
    const required = ['1', '2', '3'];
    await deckState.set({ ...DEFAULT_DECK_STATE, required });
    const ctx = ctxOf(saved());
    const design = computeDesign(ctx);
    const state = { '1': 'banned', '2': 'banned', '3': 'upper' } as Record<
      string,
      'banned' | 'upper'
    >;
    const requiredStatus = design.requiredStatus.map((r) => ({ ...r, state: state[r.skillId]! }));
    const { container } = render(<CompareTab ctx={ctx} design={{ ...design, requiredStatus }} />);
    expect(screen.getAllByText('이 대회에서 금지된 스킬이에요')).toHaveLength(1);
    expect(screen.getAllByText(/^금색 등 흰 인자로 남길 수 없는/)).toHaveLength(1);
    expect(screen.queryByText(/발동 조건이 맞지 않아요/)).toBeNull();
    expect(container.querySelector('.uma-badge[title]')).toBeNull();
    // 찾기로 충돌이 있는 줄이 가려지면 그 이유도 사라진다
    await act(() => {
      fireEvent.input(screen.getByRole('searchbox'), { target: { value: '스킬3' } });
    });
    expect(screen.queryByText('이 대회에서 금지된 스킬이에요')).toBeNull();
    expect(screen.getAllByText(/^금색 등 흰 인자로 남길 수 없는/)).toHaveLength(1);
  });
  it('이름으로 찾는다', async () => {
    render(<Page tab="compare" />);
    await act(() => {
      fireEvent.input(screen.getByRole('searchbox'), { target: { value: '스킬2' } });
    });
    expect(screen.queryByLabelText('스킬1 필수')).toBeNull();
    expect(screen.getByLabelText('스킬2 필수')).toBeTruthy();
  });
});

describe('성능 비교 탭', () => {
  const lb = (value: 1 | null) => ({
    ownership: { hasSupport: () => true, supportLB: () => value },
  });
  const show = (value: 1 | null) => {
    const ctx = { ...ctxOf(saved()), ...lb(value) };
    render(<PerfTab ctx={ctx} initial={['30001', '30002']} />);
  };
  it('돌파를 입력하지 않은 카드는 미입력으로 표시하고, 비교에 쓴 돌파를 알린다(A3)', () => {
    show(null);
    expect(screen.getAllByText('미입력')).toHaveLength(2);
    expect(screen.getAllByText('0돌로 비교')).toHaveLength(2);
    expect(screen.getByRole('columnheader', { name: /서포트30001.*\(미입력\)/ })).toBeTruthy();
  });
  it('고른 두 카드의 이름을 선택 칸 위에 보여 주고, 바꾸면 따라 바뀐다(D50)', async () => {
    show(1);
    const picked = (label: string) =>
      screen.getByRole('group', { name: label }).querySelector('.uma-strong')?.textContent;
    expect(picked('카드 1')).toBe('서포트30001 [테스트]');
    expect(picked('카드 2')).toBe('서포트30002 [테스트]');
    await act(
      () =>
        void fireEvent.keyDown(screen.getByLabelText('카드 1', { selector: 'input' }), {
          key: 'ArrowDown',
        }),
    );
    await click(screen.getByRole('option', { name: /서포트30003/ }));
    expect(picked('카드 1')).toBe('서포트30003 [테스트]');
  });
  it('입력한 돌파와 직접 고른 돌파는 그대로 표시한다', async () => {
    show(1);
    expect(screen.queryByText('미입력')).toBeNull();
    expect(screen.getByRole('columnheader', { name: /서포트30001.*\(1돌\)/ })).toBeTruthy();
    cleanup();
    show(null);
    await act(() => {
      fireEvent.change(screen.getByLabelText('돌파', { selector: 'select' }), {
        target: { value: '3' },
      });
    });
    expect(screen.queryByText('미입력')).toBeNull();
    expect(screen.getByRole('columnheader', { name: /서포트30001.*\(3돌\)/ })).toBeTruthy();
  });
});
