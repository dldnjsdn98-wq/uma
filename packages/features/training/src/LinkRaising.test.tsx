// @vitest-environment jsdom
/** 육성 기록 → 인자 평가 개체의 키운 정보(FAC-12) */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { FactorRaisingInput } from '@uma/schema/factors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { m } from './messages.ts';

const mocks = vi.hoisted(() => ({
  linkRaising: vi.fn<(id: string, r: unknown) => Promise<void>>(async () => {}),
  info: null as unknown,
  has: new Set<string>(),
  log: [] as unknown[],
  /** 기록을 읽지 못함 */
  broken: false,
  recordState: vi.fn<(id: string) => Promise<unknown>>(),
  retryLoad: vi.fn(async () => {}),
  /** 앞서 넣은 값(없으면 남는 것이 없다) */
  prev: null as unknown,
}));
vi.mock('./state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { linkRaising: mocks.linkRaising, myEvents: signal([]) };
});
vi.mock('./record-state.ts', () => ({
  logOf: () => mocks.log,
  recordState: mocks.recordState,
  raisingOf: (_: unknown, id: string) =>
    mocks.info && { ...(mocks.info as object), parents: [id === 'a' ? null : 'a', null] },
}));
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    names: { card: (id: string) => `카드${id}` },
    tiers: signal({}),
    retryLoad: mocks.retryLoad,
    scenarios: signal([{ id: 'mujinto', nameKo: '무인도에 어서 오세요' }]),
    skills: signal({}),
  };
});
vi.mock('@uma/feature-factors/selectors', async () => {
  const { mergeRaising } = await import('@uma/domain/factors');
  const { signal } = await import('@preact/signals');
  const all = [
    { id: 'a', name: '개체 가', cardId: '100101' },
    { id: 'b', name: '개체 나', cardId: '107702' },
  ];
  return {
    factorIndividuals: { list: signal(all), byId: (id: string) => all.find((x) => x.id === id) },
    factorRaisings: {
      ready: signal(true),
      byId: (id: string) => (mocks.has.has(id) ? {} : undefined),
      preview: (_: string, r: FactorRaisingInput) =>
        mergeRaising(mocks.prev as FactorRaisingInput | null, r),
    },
  };
});
const { factorIndividuals, factorRaisings } = await import('@uma/feature-factors/selectors');
const data = (await import('./data.ts')) as unknown as Record<
  'scenarios' | 'skills' | 'tiers',
  { value: unknown }
>;
const { LinkRaisingDialog } = await import('./LinkRaising.tsx');
const ready = factorRaisings.ready as unknown as { value: boolean };
const list = factorIndividuals.list as unknown as { value: unknown[] };

const info: FactorRaisingInput = {
  scenario: 'mujinto',
  trainee: '107702',
  supports: ['30179', null, null, '30032', '30215', '30257'],
  parents: [null, null],
  hintSkillIds: ['200192'],
  source: 'training',
};
const onClose = vi.fn();
const show = async () => {
  render(<LinkRaisingDialog recordId="r1" trainee="107702" onClose={onClose} />);
  await waitFor(() => expect(screen.queryByRole('status', { name: m.raising.loading })).toBeNull());
};
const btn = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const pick = (name: RegExp) => fireEvent.click(screen.getByRole('option', { name }));

beforeEach(() => {
  mocks.info = info;
  mocks.has.clear();
  mocks.prev = null;
  mocks.broken = false;
  mocks.recordState.mockImplementation(async () => {
    if (mocks.broken) throw new Error('자료');
    return {};
  });
  ready.value = true;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('[인자 평가에 연결]', () => {
  it('넘길 것을 보이고, 같은 육성마의 개체를 앞에 둔다. 고르면 연결한다', async () => {
    await show();
    expect(
      screen.getByText('무인도에 어서 오세요 · 카드107702 · 서포트 4/6 · 부모 1/2 · 힌트 1'),
    ).toBeTruthy();
    expect(screen.getAllByRole('option')[0]!.textContent).toContain('개체 나');
    expect(btn(m.raising.link).disabled).toBe(true);
    pick(/개체 나/);
    fireEvent.click(btn(m.raising.link));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.linkRaising).toHaveBeenCalledWith('b', { ...info, parents: ['a', null] });
  });

  it('개체 목록이 늦게 와도 부모를 다시 센다(D248)', async () => {
    const all = list.value;
    list.value = [];
    try {
      mocks.info = null;
      await show();
      mocks.info = info; // 부모만 있는 기록: 개체를 읽어야 넘길 것이 생긴다
      act(() => void (list.value = all));
      expect(screen.getByText(/부모 1\/2/)).toBeTruthy();
      pick(/개체 나/);
      expect(btn(m.raising.link).disabled).toBe(false);
    } finally {
      list.value = all;
    }
  });

  it('이미 키운 정보가 있으면 바꾸기 전에 묻는다. 다른 개체를 고르면 물음을 거둔다', async () => {
    mocks.has.add('a');
    await show();
    pick(/개체 가/);
    fireEvent.click(btn(m.raising.link));
    expect(screen.getByRole('alert').textContent).toBe(m.raising.replaceAsk);
    expect(mocks.linkRaising).not.toHaveBeenCalled();
    pick(/개체 나/);
    expect(screen.queryByRole('alert')).toBeNull();
    pick(/개체 가/);
    fireEvent.click(btn(m.raising.link));
    fireEvent.click(btn(m.raising.replace));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // 자기 자신은 부모로 넘기지 않는다
    expect(mocks.linkRaising).toHaveBeenCalledWith('a', { ...info, parents: [null, null] });
  });

  it('묻는 동안에는 연결한 뒤의 값과, 앞의 값이 남는 칸을 보인다(D170)', async () => {
    mocks.has.add('a');
    mocks.info = { ...info, scenario: null };
    mocks.prev = { ...info, supports: ['1', '2', '3', '4', '5', '6'], parents: ['b', null] };
    await show();
    pick(/개체 가/);
    expect(screen.getByText(/^시나리오 모름 .* 부모 0\/2/)).toBeTruthy();
    expect(screen.queryByText(m.raising.kept)).toBeNull();
    fireEvent.click(btn(m.raising.link));
    expect(
      screen.getByText('무인도에 어서 오세요 · 카드107702 · 서포트 6/6 · 부모 1/2 · 힌트 1'),
    ).toBeTruthy();
    expect(screen.getByText(m.raising.kept)).toBeTruthy();
    expect(
      screen.getByText('시나리오 무인도에 어서 오세요 · 서포트 2장 · 부모 개체 나'),
    ).toBeTruthy();
  });

  it('남는 칸이 없으면 표시하지 않는다(D170)', async () => {
    mocks.has.add('b');
    mocks.prev = info;
    await show();
    pick(/개체 나/);
    fireEvent.click(btn(m.raising.link));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText(m.raising.kept)).toBeNull();
  });

  it('키운 정보를 아직 못 읽었으면 연결하지 못한다', async () => {
    ready.value = false;
    await show();
    pick(/개체 나/);
    expect(btn(m.raising.link).disabled).toBe(true);
  });

  it('기록을 다 읽기 전에는 넘기지 않고, 자료가 늦게 오면 다시 만든다(D155·D224)', async () => {
    const pending: ((s: unknown) => void)[] = [];
    mocks.recordState.mockImplementation(() => new Promise((ok) => pending.push(ok)));
    render(<LinkRaisingDialog recordId="r1" trainee="107702" onClose={onClose} />);
    expect(screen.getByRole('status', { name: m.raising.loading })).toBeTruthy();
    pick(/개체 나/);
    expect(btn(m.raising.link).disabled).toBe(true);
    // 스킬 단계 자료가 늦게 왔다: 앞의 계산은 버린다
    data.tiers.value = {};
    await waitFor(() => expect(pending).toHaveLength(2));
    pending[0]!({});
    await Promise.resolve();
    expect(btn(m.raising.link).disabled).toBe(true);
    pending[1]!({});
    // 고른 개체는 그대로다
    await waitFor(() => expect(btn(m.raising.link).disabled).toBe(false));
    fireEvent.click(btn(m.raising.link));
    pending[2]!({});
    await waitFor(() => expect(mocks.linkRaising).toHaveBeenCalledTimes(1));
  });

  it('연 뒤에 늘어난 기록도 보낸다', async () => {
    await show();
    pick(/개체 나/);
    mocks.info = { ...info, hintSkillIds: ['200192', '200762'] };
    fireEvent.click(btn(m.raising.link));
    await waitFor(() =>
      expect(mocks.linkRaising).toHaveBeenCalledWith(
        'b',
        expect.objectContaining({ hintSkillIds: ['200192', '200762'] }),
      ),
    );
  });

  it('자료를 못 읽었으면 알리고, 다시 시도하면 이어 간다(D224)', async () => {
    mocks.broken = true;
    await show();
    expect(await screen.findByText(m.raising.notReady)).toBeTruthy();
    expect(screen.queryByRole('button', { name: m.raising.link })).toBeNull();
    mocks.broken = false;
    fireEvent.click(btn(m.load.retry));
    await waitFor(() => pick(/개체 나/));
    expect(mocks.retryLoad).toHaveBeenCalledTimes(1);
    expect(btn(m.raising.link).disabled).toBe(false);
  });

  it('실패하면 닫지 않는다', async () => {
    mocks.linkRaising.mockRejectedValueOnce(new Error('x'));
    await show();
    pick(/개체 나/);
    fireEvent.click(btn(m.raising.link));
    await waitFor(() => expect(btn(m.raising.link).disabled).toBe(false));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('넘길 것이 없는 기록, 개체가 없을 때', async () => {
    mocks.info = null;
    await show();
    expect(screen.getByText(m.raising.nothing)).toBeTruthy();
    cleanup();
    mocks.info = info;
    const all = list.value;
    list.value = [];
    await show();
    expect(screen.getByText(m.raising.noIndividuals)).toBeTruthy();
    expect(screen.queryByRole('button', { name: m.raising.link })).toBeNull();
    list.value = all;
  });
});
