// @vitest-environment jsdom
/** 화면 구성(B2·C3·C4): 첫 줄의 답, 접는 보유 줄, 탭 3개와 옛 주소 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { initRuntime, persisted, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import future from './index.ts';
import FuturePage from './FuturePage.tsx';
import { DEFAULT_PLAN, futurePlanStore } from './store.ts';

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T03:00:00Z') });
});

const GEN = path.resolve(__dirname, '../../../data/generated');
const plan = persisted(futurePlanStore);
const jewels = (v: number) =>
  plan.update((c) => ({ ...c, holdings: { ...c.holdings, jewels: v } }));
const open = async (subpath: string) => {
  render(<FuturePage subpath={subpath} query={new URLSearchParams()} />);
  await screen.findByRole('tablist', undefined, { timeout: 5000 });
};
const tab = () => screen.getByRole('tab', { selected: true }).textContent;
const pulls = () =>
  Number(
    screen
      .getByTestId('future-next')
      .querySelector('.uma-page-header__title')!
      .firstChild!.textContent!.replace(/\D/g, ''),
  );

const openState = () => within(screen.getByTestId('future-open-state')).getByRole('button');

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const file = path.join(GEN, String(url).replace(/^.*?data\//, ''));
    return new Response(readFileSync(file, 'utf8'));
  });
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', info: { appVersion: '0' }, files: {} },
  } as never);
  await startFeatures([future]);
});
beforeEach(() => plan.set(structuredClone(DEFAULT_PLAN)));
afterEach(cleanup);
afterAll(() => void vi.useRealTimers());

describe('계획 탭의 제목', () => {
  it('다음 픽업에서 몇 연인지 말하고, 보유를 고치면 바로 바뀐다', async () => {
    await open('plan');
    const before = pulls();
    await act(async () => {
      fireEvent.input(screen.getByTestId('future-hold-jewels'), { target: { value: '15000' } });
    });
    expect(pulls()).toBe(before + 100);
  });
});

describe('보유 줄', () => {
  it('비어 있으면 펼쳐 두고, 입력하는 동안 접히지 않는다', async () => {
    await open('plan');
    const input = screen.getByTestId('future-hold-jewels');
    await act(async () => void fireEvent.input(input, { target: { value: '1' } }));
    expect(screen.getByTestId('future-hold-jewels')).toBe(input);
  });

  it('값이 있으면 0을 뺀 한 줄로 접고, 누르면 편다', async () => {
    await jewels(50000);
    await open('plan');
    expect(screen.queryByTestId('future-hold-jewels')).toBeNull();
    const line = within(screen.getByTestId('future-holdings-line')).getByRole('button');
    expect(line.textContent).toBe('보유 쥬얼 50,000');
    await act(async () => void fireEvent.click(line));
    expect(screen.getByTestId('future-hold-jewels')).toHaveProperty('value', '50000');
  });
});

describe('숫자 칸(K1)', () => {
  it('비우면 0으로 계산하고, 칸을 떠나면 0을 보인다', async () => {
    await jewels(50000);
    await open('plan');
    const line = within(screen.getByTestId('future-holdings-line')).getByRole('button');
    await act(async () => void fireEvent.click(line));
    const input = screen.getByTestId<HTMLInputElement>('future-hold-jewels');
    await act(async () => void fireEvent.input(input, { target: { value: '' } }));
    expect(plan.value.value.holdings.jewels).toBe(0);
    expect(input.value).toBe('');
    await act(async () => void fireEvent.focusOut(input));
    expect(input.value).toBe('0');
  });
});

describe('구매 일정의 지우기(D20)', () => {
  it('줄 안의 지우기 버튼은 그 줄의 고치기를 시작하지 않는다', async () => {
    const buy = (id: string) => ({
      id,
      packageId: 'daily-jewel-pack',
      from: null,
      to: null,
      count: null,
    });
    await plan.update((c) => ({ ...c, purchases: [buy('a'), buy('b')] }));
    await open('plan');
    await act(async () => void fireEvent.click(openState()));
    const remove = screen.getAllByRole('button', { name: '구매 일정 지우기' })[0]!;
    // Enter를 표가 가로채면(preventDefault) 브라우저가 버튼을 누르지 않는다
    expect(fireEvent.keyDown(remove, { key: 'Enter' })).toBe(true);
    await act(async () => void fireEvent.click(remove));
    expect(plan.value.value.purchases.map((e) => e.id)).toEqual(['b']);
    expect(screen.getByTestId('purchase-add').textContent).toBe('추가');
    expect(screen.queryByTestId('purchase-cancel')).toBeNull();
  });
});

describe('화면의 순서(T30)', () => {
  const titles = () => screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent);

  it('일정은 보유 입력 없이 제목 다음에 바로 나오고, 고르기는 지금 고른 것을 말한다', async () => {
    await open('events');
    expect(titles()).toEqual(['다가오는 일정']);
    expect(screen.queryByTestId('future-hold-jewels')).toBeNull();
    const filter = screen.getByRole('button', { name: '모든 종류' });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^픽업/ })));
    await act(async () => void fireEvent.click(screen.getByRole('switch')));
    expect(filter.textContent).toBe('종류 1개, 지난 일정 포함');
    expect(titles()).toEqual(['지난 일정까지']);
  });

  it('폰에서는 고르기를 접어 둔다', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    await open('events');
    const filter = screen.getByRole('button', { name: '모든 종류' });
    expect(filter.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('switch')).toBeNull();
    await act(async () => void fireEvent.click(filter));
    expect(screen.getByRole('switch', { name: '지난 일정 포함' })).toBeTruthy();
    vi.stubGlobal('matchMedia', undefined);
  });

  it('계산 조건은 계획과 기간 수입에서 열린다', async () => {
    for (const path of ['plan', 'income']) {
      await open(path);
      await act(async () => void fireEvent.click(openState()));
      expect(screen.getByRole('dialog', { name: '계산 조건' })).toBeTruthy();
      cleanup();
    }
  });
});

describe('탭', () => {
  it('계획, 일정, 계산 3개다', async () => {
    await open('');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['계획', '일정', '계산']);
    expect(tab()).toBe('계획');
  });

  it('줄이기 전 주소는 그 내용이 있는 곳을 연다', async () => {
    await open('income');
    expect(tab()).toBe('계산');
    expect(screen.getByRole('table', { name: '기간 수입' })).toBeTruthy();
    cleanup();
    await open('odds');
    expect(tab()).toBe('계산');
    expect(screen.getByTestId('odds-jewels')).toBeTruthy();
    cleanup();
    await open('scenarios');
    expect(tab()).toBe('계획');
    expect(screen.getByRole('table', { name: '시나리오 비교' })).toBeTruthy();
  });

  it('시나리오, 몬테카를로 확인, 두 픽업에 나누기는 접혀 있다', async () => {
    const more = (name = '더 보기') => screen.getByRole('button', { name });
    await open('plan');
    expect(screen.queryByRole('table', { name: '시나리오 비교' })).toBeNull();
    await act(async () => void fireEvent.click(more('시나리오 비교')));
    expect(screen.getByRole('table', { name: '시나리오 비교' })).toBeTruthy();
    cleanup();
    await open('odds');
    expect(screen.queryByRole('button', { name: '몬테카를로 확인' })).toBeNull();
    await act(async () => void fireEvent.click(more()));
    expect(screen.getByRole('button', { name: '몬테카를로 확인' })).toBeTruthy();
    expect(screen.getByRole('table', { name: '두 픽업에 나누기' })).toBeTruthy();
  });
});
