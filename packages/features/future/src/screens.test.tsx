// @vitest-environment jsdom
/** 픽업·수입 고치기와 일정 표의 동작(저장소는 메모리, 데이터는 generated). 저장되는 기록 모양까지 본다 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { initRuntime, keyedStore, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import future from './index.ts';
import FuturePage from './FuturePage.tsx';
import { futureOverridesStore, type FutureOverride } from './store.ts';

// 데이터 기준일 근처로 고정한다(오늘이 지나가도 픽업·수입이 남아 있게)
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T03:00:00Z') });
});

const GEN = path.resolve(__dirname, '../../../data/generated');
const store = () => keyedStore(futureOverridesStore);
const saved = async () => (await store().list()).map((r) => r.value);
const button = (root: HTMLElement, name: string | RegExp) =>
  within(root).getByRole('button', { name });
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const type = (el: HTMLElement, value: string) =>
  act(async () => void fireEvent.input(el, { target: { value } }));
const dialog = () => screen.getAllByRole('dialog').at(-1)!;
const open = async (subpath: string) => {
  render(<FuturePage subpath={subpath} query={new URLSearchParams()} {...({} as object)} />);
  await screen.findByRole('table', undefined, { timeout: 5000 });
};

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
beforeEach(async () => {
  for (const { value } of await store().list()) await store().delete(value.id);
});
afterEach(cleanup);
afterAll(() => void vi.useRealTimers());

describe('픽업 고치기', () => {
  const openFirst = async () => {
    await open('plan');
    await click(screen.getAllByTestId('future-banner-row')[0]!);
    await click(button(dialog(), '고치기'));
    return screen.getByTestId('future-banner-edit');
  };

  it('메모만 고치면 메모만 저장하고, 원래대로 돌리면 기록을 지운다', async () => {
    let form = await openFirst();
    await type(within(form).getByLabelText('메모'), ' 메모 ');
    await click(button(form, '저장'));
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    const [o] = (await saved()) as Extract<FutureOverride, { kind: 'editBanner' }>[];
    expect(o).toEqual({
      id: `edit-banner-${o!.target}`,
      kind: 'editBanner',
      target: o!.target,
      note: '메모',
    });

    form = await screen.findByTestId('future-banner-edit').catch(async () => {
      await click(button(dialog(), '고치기'));
      return screen.getByTestId('future-banner-edit');
    });
    await type(within(form).getByLabelText('메모'), '');
    await click(button(form, '저장'));
    await waitFor(async () => expect(await saved()).toEqual([]));
  });

  it('종료일이 시작일보다 이르면 저장할 수 없다', async () => {
    const form = await openFirst();
    await type(within(form).getByLabelText('종료'), '2020-01-01');
    expect(button(form, '저장')).toHaveProperty('disabled', true);
  });

  it('픽업을 추가하고, 추가한 픽업은 그 기록을 바로 고친다', async () => {
    await open('plan');
    await click(button(document.body, '픽업 추가'));
    const d = dialog();
    await type(within(d).getByLabelText('픽업 이름'), '내 픽업');
    await type(within(d).getByLabelText('시작'), '2099-01-02');
    await click(button(d, '추가'));
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    expect((await saved())[0]).toMatchObject({
      kind: 'banner',
      name: '내 픽업',
      start: '2099-01-02',
      end: null,
      bannerKind: 'chara',
      freePulls: 0,
    });
  });
});

describe('수입 고치기', () => {
  const openCategory = async (name: string) => {
    await open('income');
    await type(screen.getByTestId('income-to'), '2027-12-31');
    await click(within(screen.getByRole('table')).getByText(name));
  };
  const row = (i: number) => within(within(dialog()).getByRole('table')).getAllByRole('row')[i]!;

  it('보상만 고치면 보상만 저장하고, 숨기면 숨김 기록을 남긴다', async () => {
    await openCategory('시나리오, 로그인 보상');
    await click(row(1));
    await type(within(dialog()).getByLabelText('쥬얼'), '777');
    await click(button(dialog(), '저장'));
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    const [edit] = (await saved()) as Extract<FutureOverride, { kind: 'editIncome' }>[];
    expect(edit).toEqual({
      id: `edit-income-${edit!.target}`,
      kind: 'editIncome',
      target: edit!.target,
      reward: { ...edit!.reward, jewels: 777 },
    });

    await click(row(2));
    await click(button(dialog(), '숨기기'));
    await waitFor(async () => expect(await saved()).toHaveLength(2));
    expect((await saved()).some((o) => o.kind === 'hide')).toBe(true);
  });

  it('내가 추가한 수입은 그 기록을 바로 고친다', async () => {
    const mine: FutureOverride = {
      id: 'mine',
      kind: 'income',
      name: '내 수입',
      date: '2027-01-01',
      reward: { jewels: 1, charTickets: 0, supportTickets: 0, shards: 0 },
    };
    await store().put('mine', mine);
    await openCategory('기타');
    await click(within(dialog()).getByText('내 수입'));
    await type(within(dialog()).getByLabelText('쥬얼'), '5');
    await click(button(dialog(), '저장'));
    await waitFor(async () =>
      expect(await saved()).toEqual([{ ...mine, reward: { ...mine.reward, jewels: 5 } }]),
    );
  });
});

describe('일정', () => {
  it('종류로 거르고, 줄을 누르면 상세가 열린다', async () => {
    await open('events');
    const chip = screen.getByRole('button', { name: /^챔피언스 미팅/ });
    await click(chip);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.textContent).toContain('챔피언스 미팅');
    await click(rows[0]!);
    expect(within(dialog()).getByText('출처')).toBeTruthy();
  });
});
