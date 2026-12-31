// @vitest-environment jsdom
/** 픽업·수입 고치기와 일정 표의 동작(저장소는 메모리, 데이터는 generated). 저장되는 기록 모양까지 본다 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { initRuntime, keyedStore, persisted, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import future from './index.ts';
import FuturePage from './FuturePage.tsx';
import { futureData } from './data.ts';
import { futureOverridesStore, futurePlanStore, type FutureOverride } from './store.ts';

// 데이터 기준일 근처로 고정한다(오늘이 지나가도 픽업·수입이 남아 있게)
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T03:00:00Z') });
});

/** 켜면 저장이 모두 실패한다(저장 공간 부족) */
let failWrites = false;
/** 있으면 이 약속이 끝난 뒤에 쓴다(느린 저장소) */
let holdWrites: Promise<void> | null = null;

const GEN = path.resolve(__dirname, '../../../data/generated');
const store = () => keyedStore(futureOverridesStore);
const saved = async () => (await store().list()).map((r) => r.value);
const button = (root: HTMLElement, name: string | RegExp) =>
  within(root).getByRole('button', { name });
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const type = (el: HTMLElement, value: string) =>
  act(async () => void fireEvent.input(el, { target: { value } }));
const openState = () => within(screen.getByTestId('future-open-state')).getByRole('button');
const dialog = () => screen.getAllByRole('dialog').at(-1)!;
const open = async (subpath: string) => {
  render(<FuturePage subpath={subpath} query={new URLSearchParams()} />);
  await screen.findByRole('table', undefined, { timeout: 5000 });
};

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const file = path.join(GEN, String(url).replace(/^.*?data\//, ''));
    return new Response(readFileSync(file, 'utf8'));
  });
  const memory = createMemoryBackend();
  const put = memory.put.bind(memory);
  memory.put = async (...args) => {
    await holdWrites;
    if (failWrites) throw new Error('저장 공간 부족');
    await put(...args);
  };
  initRuntime({
    storage: createStorage(memory),
    platform: { kind: 'web', info: { appVersion: '0' }, files: {} },
  } as never);
  await startFeatures([future]);
});
beforeEach(async () => {
  failWrites = false;
  holdWrites = null;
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

  it('시작일을 고치면 보인 종료일도 함께 저장한다(D301)', async () => {
    const form = await openFirst();
    const end = within(form).getByLabelText<HTMLInputElement>('종료').value;
    await type(within(form).getByLabelText('시작'), '2026-12-01');
    await click(button(form, '저장'));
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    expect((await saved())[0]).toMatchObject({ kind: 'editBanner', start: '2026-12-01', end });
  });

  it('시작일로 맞춰 보인 종료일은 메모만 고칠 때 저장값을 바꾸지 않는다(D324)', async () => {
    // 저장된 종료일이 예상 시작일보다 이른 픽업(보정으로 시작일이 늦어진 것과 같은 상태)
    const banner = futureData.value!.banners.items.find(
      (b) => !b.dates.krDate && b.dates.krEstimated! > '2026-12-31' && b.endKr,
    )!;
    const record = {
      id: `edit-banner-${banner.id}`,
      kind: 'editBanner' as const,
      target: banner.id,
      end: '2026-12-25',
    };
    await store().put(record.id, record);
    await open('plan');
    const row = screen
      .getAllByTestId('future-banner-row')
      .find((r) => r.querySelector('strong')!.title === banner.name)!;
    await click(row);
    await click(button(dialog(), '고치기'));
    const form = screen.getByTestId('future-banner-edit');
    const field = (name: string) => within(form).getByLabelText<HTMLInputElement>(name);
    expect(field('종료').value).toBe(banner.dates.krEstimated);
    await type(field('메모'), '메모');
    await click(button(form, '저장'));
    await waitFor(async () => expect(await saved()).toEqual([{ ...record, note: '메모' }]));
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

describe('픽업 추가(D21)', () => {
  it('남은 픽업이 없어도 추가 드로어가 열린다', async () => {
    const plan = persisted(futurePlanStore);
    await plan.update((c) => ({ ...c, base: '2098-01-01' }));
    try {
      render(<FuturePage subpath="plan" query={new URLSearchParams()} />);
      await click(await screen.findByRole('button', { name: '픽업 추가' }));
      await type(within(dialog()).getByLabelText('픽업 이름'), '내 픽업');
      await type(within(dialog()).getByLabelText('시작'), '2098-02-01');
      await click(button(dialog(), '추가'));
      await waitFor(async () => expect(await saved()).toHaveLength(1));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect((await screen.findByTestId('future-banner-row')).textContent).toContain('내 픽업');
    } finally {
      await plan.update((c) => ({ ...c, base: null }));
    }
  });

  it('종료일이 시작일보다 이르면 추가할 수 없다', async () => {
    await open('plan');
    await click(button(document.body, '픽업 추가'));
    await type(within(dialog()).getByLabelText('픽업 이름'), '내 픽업');
    await type(within(dialog()).getByLabelText('시작'), '2099-01-10');
    await type(within(dialog()).getByLabelText('종료'), '2099-01-09');
    expect(button(dialog(), '추가')).toHaveProperty('disabled', true);
    await type(within(dialog()).getByLabelText('종료'), '2099-01-10');
    expect(button(dialog(), '추가')).toHaveProperty('disabled', false);
  });
});

describe('저장 실패(D22)', () => {
  const spies = () => ({
    error: vi.spyOn(toast, 'error'),
    success: vi.spyOn(toast, 'success'),
    show: vi.spyOn(toast, 'show'),
  });
  const onlyFailure = async (t: ReturnType<typeof spies>) => {
    await waitFor(() => expect(t.error).toHaveBeenCalledTimes(1));
    expect(t.success).not.toHaveBeenCalled();
    expect(t.show).not.toHaveBeenCalled();
  };

  it('픽업 추가가 실패하면 알리고, 드로어와 입력을 남긴다', async () => {
    await open('plan');
    await click(button(document.body, '픽업 추가'));
    await type(within(dialog()).getByLabelText('픽업 이름'), '내 픽업');
    await type(within(dialog()).getByLabelText('시작'), '2099-01-10');
    const t = spies();
    failWrites = true;
    await click(button(dialog(), '추가'));
    await onlyFailure(t);
    expect(within(dialog()).getByLabelText('픽업 이름')).toHaveProperty('value', '내 픽업');
  });

  it('픽업 숨기기가 실패하면 알리고, 드로어를 닫지 않는다', async () => {
    await open('plan');
    await click(screen.getAllByTestId('future-banner-row')[0]!);
    const t = spies();
    failWrites = true;
    await click(button(dialog(), '숨기기'));
    await onlyFailure(t);
    expect(screen.queryByRole('dialog')).not.toBeNull();
  });

  it('수입 추가가 실패하면 알리고, 드로어와 입력을 남긴다', async () => {
    await open('income');
    await click(button(document.body, '수입 추가'));
    await type(within(dialog()).getByLabelText('이름'), '내 수입');
    await type(within(dialog()).getByLabelText('날짜(한국)'), '2027-01-10');
    const t = spies();
    failWrites = true;
    await click(button(dialog(), '추가'));
    await onlyFailure(t);
    expect(within(dialog()).getByLabelText('이름')).toHaveProperty('value', '내 수입');
  });

  it('구매 일정은 저장이 끝난 뒤에만 추가됨을 알리고 입력을 비운다', async () => {
    await open('plan');
    await click(openState());
    await type(screen.getByTestId('purchase-from'), '2027-01-10');
    const t = spies();
    failWrites = true;
    await click(screen.getByTestId('purchase-add'));
    await onlyFailure(t);
    expect(screen.getByTestId('purchase-from')).toHaveProperty('value', '2027-01-10');

    failWrites = false;
    await click(screen.getByTestId('purchase-add'));
    await waitFor(() => expect(t.success).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('purchase-from')).toHaveProperty('value', '');
    await click(button(dialog(), '구매 일정 지우기'));
  });
});

describe('구매 일정 저장이 느릴 때', () => {
  afterEach(() => persisted(futurePlanStore).update((c) => ({ ...c, purchases: [] })));

  it('화면이 바뀌기 전에 잇달아 고쳐도 앞의 변경을 되살리거나 잃지 않는다(D460)', async () => {
    const plan = persisted(futurePlanStore);
    const buy = (id: string) => ({
      id,
      packageId: 'daily-jewel-pack',
      from: null,
      to: null,
      count: null,
    });
    const ids = () => plan.value.value.purchases.map((e) => e.id);
    await plan.update((c) => ({ ...c, purchases: ['a', 'b', 'c'].map(buy) }));
    await open('plan');
    await click(openState());
    const remove = () => screen.getAllByRole('button', { name: '구매 일정 지우기' });
    const [first, second] = remove();
    await act(async () => {
      fireEvent.click(first!);
      fireEvent.click(second!);
    });
    await waitFor(() => expect(ids()).toEqual(['c']));

    // 지우자마자 추가: 지운 줄이 돌아오지 않는다
    await act(async () => {
      fireEvent.click(remove()[0]!);
      fireEvent.click(screen.getByTestId('purchase-add'));
    });
    await waitFor(() => expect(ids()).toHaveLength(1));
    expect(ids()).not.toContain('c');

    await waitFor(() =>
      expect(screen.getByTestId('purchase-add')).toHaveProperty('disabled', false),
    );

    // 다른 곳에서 바뀐 뒤 화면이 따라오기 전에 고쳐도 그 변경을 지킨다
    const [mine] = ids();
    await click(within(dialog()).getAllByRole('row')[1]!);
    await type(screen.getByTestId('purchase-from'), '2027-01-10');
    await act(async () => {
      void plan.update((c) => ({ ...c, purchases: [...c.purchases, buy('other')] }));
      fireEvent.click(screen.getByTestId('purchase-add'));
    });
    await waitFor(() => expect(ids()).toEqual([mine, 'other']));
    expect(plan.value.value.purchases[0]!.from).toBe('2027-01-10');
  });

  it('고치는 사이 그 줄이 지워졌으면(다른 탭) 입력을 버리지 않고 다시 넣는다', async () => {
    const plan = persisted(futurePlanStore);
    const row = { id: 'a', packageId: 'daily-jewel-pack', from: null, to: null, count: null };
    await plan.update((c) => ({ ...c, purchases: [row] }));
    await open('plan');
    await click(openState());
    await click(within(dialog()).getAllByRole('row')[1]!);
    await type(screen.getByTestId('purchase-from'), '2027-01-10');
    await act(async () => plan.update((c) => ({ ...c, purchases: [] })));
    await click(screen.getByTestId('purchase-add'));
    await waitFor(() =>
      expect(plan.value.value.purchases).toEqual([{ ...row, from: '2027-01-10' }]),
    );
  });

  it('저장하는 동안 새로 넣은 값은 지우지 않는다', async () => {
    await open('plan');
    await click(openState());
    await type(screen.getByTestId('purchase-from'), '2027-01-10');
    let release!: () => void;
    holdWrites = new Promise((r) => (release = r));
    const success = vi.spyOn(toast, 'success');
    await click(screen.getByTestId('purchase-add'));
    expect(screen.getByTestId('purchase-add')).toHaveProperty('disabled', true);
    await type(screen.getByTestId('purchase-from'), '2027-02-20');
    release();
    await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('purchase-from')).toHaveProperty('value', '2027-02-20');
    await click(button(dialog(), '구매 일정 지우기'));
  });
});

describe('쥬얼 잔액 레일의 달 눈금(D473)', () => {
  const months = () =>
    [...document.querySelectorAll('.uma-rail__tick-label')].map((t) => t.textContent);

  it('기준일이 29·30·31일이어도 달을 건너뛰거나 되풀이하지 않는다', async () => {
    const plan = persisted(futurePlanStore);
    for (const base of ['2026-12-29', '2026-12-30', '2026-12-31']) {
      await plan.update((c) => ({ ...c, base }));
      await open('plan');
      expect(months(), base).toEqual(['12월', '2월', '4월', '6월', '8월', '10월', '12월']);
      cleanup();
    }
    await plan.update((c) => ({ ...c, base: null }));
  });
});

describe('일정', () => {
  it('픽업 상세에 출처가 나오고, 값이 없는 보상 행은 빠진다(D474)', async () => {
    await store().put('mine', {
      id: 'mine',
      kind: 'banner',
      name: '내 픽업',
      start: '2027-01-02',
      end: null,
      bannerKind: 'chara',
      freePulls: 0,
    });
    await open('events');
    const detail = async (name: string) => {
      const row = within(screen.getByRole('table'))
        .getAllByRole('row')
        .find((r) => r.textContent!.includes(name))!;
      await click(row);
      return within(dialog());
    };
    // 무료 연차가 없는 데이터 픽업: 보상 없음, 출처 있음
    const city = await detail('에스푸아르 시티');
    expect(city.queryByText('보상')).toBeNull();
    expect(city.getByText('출처').nextElementSibling!.textContent).toMatch(/\S/);
    // 무료 연차가 있으면 보상으로 보인다
    const free = await detail('스틸 인 러브');
    expect(free.getByText('보상').nextElementSibling!.textContent).toBe('무료 100연');
    // 내가 추가한 픽업은 출처도 없다
    const mine = await detail('내 픽업');
    expect(mine.queryByText('보상')).toBeNull();
    expect(mine.queryByText('출처')).toBeNull();
    // 어느 행도 이름만 남지 않는다
    for (const dd of dialog().querySelectorAll('.future-dl dd'))
      expect(dd.textContent).toMatch(/\S/);
  });

  it('종류별 건수는 지금 보이는 일정만 센다(D463)', async () => {
    await open('events');
    const chip = (name: RegExp) => screen.queryByRole('button', { name });
    const count = (el: HTMLElement | null) =>
      Number(el!.querySelector('.uma-chip__count')!.textContent);
    const rows = () => within(screen.getByRole('table')).getAllByRole('row').length - 1;
    const cm = /^챔피언스 미팅/;
    const upcoming = count(chip(cm));
    await click(chip(cm)!);
    expect(rows()).toBe(upcoming);
    await click(screen.getByRole('switch', { name: '지난 일정 포함' }));
    const all = count(chip(cm));
    expect(all).toBeGreaterThan(upcoming);
    expect(rows()).toBe(all);
    await click(chip(cm)!);

    // 지난 것뿐인 종류를 고른 채 지난 일정을 빼도 칩이 남아 고르기를 풀 수 있다
    const monthly = /^먼슬리 매치/;
    await click(chip(monthly)!);
    await click(screen.getByRole('switch', { name: '지난 일정 포함' }));
    expect(count(chip(monthly))).toBe(0);
    await click(chip(monthly)!);
    expect(chip(monthly)).toBeNull();
  });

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

describe('폰에서도 읽히는 설명(D63)', () => {
  const badges = () =>
    [...dialog().querySelectorAll('.future-rewards .uma-badge')].map((b) => b.textContent);

  it('일정 상세는 보상 재화의 이름과 예상 근거를 글자로 적는다', async () => {
    await open('events');
    await click(screen.getByRole('button', { name: /^챔피언스 미팅/ }));
    await click(within(screen.getByRole('table')).getAllByRole('row')[1]!);
    expect(within(dialog()).getByText('예상 근거')).toBeTruthy();
    expect(within(dialog()).getByText('한국 일정 예상(기본 모델)')).toBeTruthy();
    expect(badges()[0]).toMatch(/^쥬얼 [\d,]+$/);
  });

  it('픽업 상세는 시트의 원래 이름, 예상 근거, 픽업 전 수입의 재화 이름을 글자로 적는다', async () => {
    await open('plan');
    const row = screen
      .getAllByTestId('future-banner-row')
      .find((r) => r.textContent!.includes('예상'))!;
    const original = row.querySelector('strong')!.title;
    await click(row);
    expect(within(dialog()).getByText('원래 이름').nextElementSibling!.textContent).toBe(original);
    expect(within(dialog()).getByText('예상 근거')).toBeTruthy();
    expect(badges().some((t) => /^쥬얼 [\d,]+$/.test(t!))).toBe(true);
  });

  it('수입 상세는 예상 근거를 글자로 적는다', async () => {
    await open('income');
    await type(screen.getByTestId('income-to'), '2027-12-31');
    await click(within(screen.getByRole('table')).getByText('시나리오, 로그인 보상'));
    const row = within(within(dialog()).getByRole('table'))
      .getAllByRole('row')
      .find((r) => r.textContent!.includes('예상'))!;
    await click(row);
    expect(within(dialog()).getByText('한국 일정 예상(기본 모델)')).toBeTruthy();
  });
});
