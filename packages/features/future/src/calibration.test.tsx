// @vitest-environment jsdom
/** 화면을 연 채로 상태가 바뀔 때: 일정 보정(D302), 늦게 오는 자료(D304), 확률 조건(D306) */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { signal } from '@preact/signals';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { makeKrCalibration, type KrCalibration } from '@uma/domain/kr-release';
import { initRuntime, persisted, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import type { KrJpOffsetModel } from '@uma/schema/data';

const calibration = signal<KrCalibration | null>(null);
vi.mock('@uma/feature-shell/selectors', async (original) => ({
  ...(await original<object>()),
  get krCalibration() {
    return calibration;
  },
}));
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T03:00:00Z') });
});

const { default: future } = await import('./index.ts');
const { default: FuturePage } = await import('./FuturePage.tsx');
const { futurePlanStore } = await import('./store.ts');
const { StateDrawer } = await import('./StateDrawer.tsx');
const { futureData, loadFutureData } = await import('./data.ts');

const GEN = path.resolve(__dirname, '../../../data/generated');
const open = async (subpath: string) => {
  render(<FuturePage subpath={subpath} query={new URLSearchParams()} />);
  await screen.findByRole('tablist', undefined, { timeout: 5000 });
};
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const type = (el: HTMLElement, value: string) =>
  act(async () => void fireEvent.input(el, { target: { value } }));
const table = (name: string) => screen.getByRole('table', { name }).textContent;
/** 데이터가 오기 전에는 멈춰 있는 fetch */
let ready!: () => void;
const gate = new Promise<void>((r) => (ready = r));

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    await gate;
    const file = path.join(GEN, String(url).replace(/^.*?data\//, ''));
    return new Response(readFileSync(file, 'utf8'));
  });
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', info: { appVersion: '0' }, files: {} },
  } as never);
  await startFeatures([future]);
});
afterEach(() => {
  cleanup();
  calibration.value = null;
});
afterAll(() => void vi.useRealTimers());

describe('자료보다 먼저 연 계산 조건(D304)', () => {
  it('자료가 오면 첫 패키지가 골라져 바로 추가할 수 있다', async () => {
    // 화면은 자료가 온 뒤에 계산 조건을 보이지만, 드로어 자체가 늦은 자료를 견뎌야 한다
    render(
      <StateDrawer open onClose={() => {}} plan={persisted(futurePlanStore)} overrides={[]} />,
    );
    expect(futureData.value).toBeNull();
    expect(screen.getByTestId('purchase-add')).toHaveProperty('disabled', true);
    await act(async () => {
      ready();
      await loadFutureData();
    });
    await vi.waitFor(() => expect(futureData.value).not.toBeNull());
    await act(async () => {});
    expect(screen.getByTestId('purchase-add')).toHaveProperty('disabled', false);
    await click(screen.getByTestId('purchase-add'));
    const plan = persisted(futurePlanStore);
    const first = futureData.value!.income.packages[0]!.id;
    await vi.waitFor(() =>
      expect(plan.value.value.purchases.map((p) => p.packageId)).toEqual([first]),
    );
    await act(async () => void (await plan.update((c) => ({ ...c, purchases: [] }))));
  });
});

describe('화면을 연 채 바꾼 일정 보정(D302)', () => {
  const model = JSON.parse(
    readFileSync(path.join(GEN, 'kr-jp-offset.json'), 'utf8'),
  ) as KrJpOffsetModel;
  /** 최근 일본 날짜들의 한국 예상일을 60일 늦춘다 */
  const later = () => {
    const last = model.anchors.at(-1)!;
    const kr = new Date(Date.parse(last.krDate) + 60 * 86_400_000).toISOString().slice(0, 10);
    calibration.value = makeKrCalibration(model, [{ jpDate: last.jpDate, krDate: kr }]);
  };
  /** 연 채로 바꾼 표가, 바꾼 뒤 새로 연 표와 같아야 한다 */
  const check = async (show: () => Promise<string | null>, name: string) => {
    const before = await show();
    await act(async () => later());
    const live = table(name);
    expect(live).not.toBe(before);
    cleanup();
    expect(await show()).toBe(live);
  };

  it('기간 수입', () =>
    check(async () => {
      await open('income');
      await type(screen.getByTestId('income-to'), '2027-03-31');
      return table('기간 수입');
    }, '기간 수입'));

  it('시나리오 비교', () =>
    check(async () => {
      await open('scenarios');
      return table('시나리오 비교');
    }, '시나리오 비교'));
});

describe('가챠 기대값(D306)', () => {
  const input = (label: string) =>
    screen.getByLabelText<HTMLElement>(label, { selector: 'input', exact: false });
  it('조건을 바꾸면 이전 조건의 몬테카를로 결과를 지운다', async () => {
    await open('odds');
    await click(screen.getByRole('button', { name: '더 보기' }));
    for (const [label, value] of [
      ['목표 돌파', '0'],
      ['한계돌파석', '1'],
      ['보유 돌파', '2'],
    ] as const) {
      await click(screen.getByRole('button', { name: '몬테카를로 확인' }));
      expect(screen.getByTestId('odds-mc')).toBeTruthy();
      await type(input(label), value);
      expect(screen.queryByTestId('odds-mc'), label).toBeNull();
      await type(input('목표 돌파'), '4');
    }
  });

  it('횟수가 적어도 두 픽업에 나누기의 줄 키가 겹치지 않는다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await open('odds');
    await click(screen.getByRole('button', { name: '더 보기' }));
    await type(screen.getByTestId('odds-jewels'), '300');
    const rows = () =>
      within(screen.getByRole('table', { name: '두 픽업에 나누기' }))
        .getAllByRole('row')
        .slice(1)
        .map((r) => within(r).getAllByRole('cell')[0]!.textContent);
    expect(rows()).toEqual(['0', '1', '2']);
    await type(screen.getByTestId('odds-jewels'), '30000');
    expect(rows()).toEqual(['0', '50', '100', '150', '200']);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
