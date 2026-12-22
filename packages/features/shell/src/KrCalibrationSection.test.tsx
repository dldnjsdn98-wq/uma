// @vitest-environment jsdom
import { options, render as preactRender } from 'preact';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { Platform } from '@uma/platform';
import type { OffsetModel } from '@uma/domain/kr-release';
import { initRuntime, persisted, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import shell from './index.ts';
import { krCalibrationStore, type KrCalibrationPairInput } from './kr-calibration.ts';
import { krBaseModel } from './kr-model.ts';
import { krCalibration } from './selectors.ts';
import { KrCalibrationSection } from './KrCalibrationSection.tsx';

const model: OffsetModel = {
  anchors: [
    { jpDate: '2021-08-20', krDate: '2022-12-09', offsetDays: 476, support: 4 },
    { jpDate: '2025-06-27', krDate: '2026-10-16', offsetDays: 476, support: 100 },
  ],
  extrapolation: { krDaysPerJpDay: 1, fittedFrom: '2025-10-28', fittedTo: '2026-10-16' },
};
const platform = { kind: 'web', has: () => false } as unknown as Platform;
const store = persisted(krCalibrationStore);
const settle = () => new Promise((r) => setTimeout(r, 0));
let stop = () => {};

beforeAll(async () => {
  krBaseModel.value = model; // 네트워크 없이 기본 모델을 넣는다
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([shell]));
  await store.set({ pairs: [{ jpDate: '2025-08-01', krDate: '2026-11-10', note: '픽업' }] });
  await settle();
});
afterAll(() => {
  cleanup();
  stop();
});

describe('설정 > 한국 서버 일정 보정', () => {
  it('설정 화면: 상태·차이 표시, 잘못된 쌍은 저장하지 않고, 초기화하면 기본 모델', async () => {
    render(<KrCalibrationSection />);
    expect(screen.getByTestId('kr-calibration-status').textContent).toBe('보정 1개 적용 중');
    // 무엇과 견준 값인지 글자로 보인다. 폰에서는 title을 읽을 수 없다(D63)
    const delta = screen.getByText('기본 예상보다 10일 빠름');
    expect(delta.hasAttribute('title')).toBe(false);
    const krDate = screen.getByLabelText('한국 날짜');
    fireEvent.input(krDate, { target: { value: '2026-11-20' } });
    expect(await screen.findByText('기본 예상과 같음')).toBeTruthy();
    fireEvent.input(krDate, { target: { value: '2026-11-23' } });
    expect(await screen.findByText('기본 예상보다 3일 늦음')).toBeTruthy();

    // 두 번째 쌍: 한국 날짜가 일본보다 빠름 → 오류, 저장 안 함
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    const jp = screen.getAllByLabelText('일본 날짜');
    const kr = screen.getAllByLabelText('한국 날짜');
    fireEvent.input(jp[1]!, { target: { value: '2025-09-01' } });
    fireEvent.input(kr[1]!, { target: { value: '2025-08-01' } });
    expect(await screen.findByText('한국 날짜가 일본 날짜보다 빨라요')).toBeTruthy();
    await settle();
    expect(store.value.value.pairs).toHaveLength(1);

    // 고치면 저장된다
    fireEvent.input(kr[1]!, { target: { value: '2026-12-11' } });
    await waitFor(() => expect(store.value.value.pairs).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: '초기화' }));
    await waitFor(() => expect(store.value.value.pairs).toEqual([]));
    expect(screen.getByTestId('kr-calibration-status').textContent).toBe('기본 모델 사용 중');
    expect(krCalibration.value).toBeNull();
  });

  it('날짜를 한 칸만 고른 행은 저장소가 다시 읽혀도 남는다(실기기 버그 재현)', async () => {
    await store.set({ pairs: [] });
    cleanup();
    render(<KrCalibrationSection />);
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    fireEvent.input(screen.getByLabelText('일본 날짜'), { target: { value: '2025-09-01' } });
    // 안드로이드(IndexedDB)처럼 저장 뒤 같은 내용을 새 객체로 다시 읽어 온다
    await store.reload();
    await settle();
    expect(screen.getAllByTestId('kr-calibration-pair')).toHaveLength(1);
    expect((screen.getByLabelText('일본 날짜') as HTMLInputElement).value).toBe('2025-09-01');
    expect(screen.getByTestId('kr-calibration-status').textContent).toBe('기본 모델 사용 중');
    expect(store.value.value.pairs).toEqual([]); // 반쪽 쌍은 계산·저장에 쓰지 않는다

    // 한국 날짜 칸만 먼저 고른 행도 같다
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    fireEvent.input(screen.getAllByLabelText('한국 날짜')[1]!, { target: { value: '2026-12-01' } });
    await store.reload();
    await settle();
    expect(screen.getAllByTestId('kr-calibration-pair')).toHaveLength(2);

    // 첫 행을 마저 채우면 그 쌍만 저장된다
    fireEvent.input(screen.getAllByLabelText('한국 날짜')[0]!, { target: { value: '2026-12-11' } });
    await waitFor(() =>
      expect(store.value.value.pairs).toEqual([
        { jpDate: '2025-09-01', krDate: '2026-12-11', note: '' },
      ]),
    );
    await store.reload();
    await settle();
    expect(screen.getAllByTestId('kr-calibration-pair')).toHaveLength(2);
    expect(screen.getByTestId('kr-calibration-status').textContent).toBe('보정 1개 적용 중');
  });

  describe('그린 뒤에 하는 일(effect)이 늦게 돌 때(느린 기기, D47)', () => {
    // testing-library는 effect까지 바로 끝내 버린다. 실제처럼 늦추려고 직접 그리고, effect를 모아 뒀다가 돌린다
    const queued: (() => void)[] = [];
    const root = document.createElement('div');
    const rows = () => [...root.querySelectorAll('[data-testid="kr-calibration-pair"]')];
    const inputs = () => [...root.querySelectorAll<HTMLInputElement>('input[type="date"]')];
    const click = (text: string) =>
      [...root.querySelectorAll('button')].find((b) => b.textContent === text)!.click();
    const type = (el: HTMLInputElement, value: string) => {
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const flush = async () => {
      for (const run of queued.splice(0)) run();
      await settle();
    };
    const mount = async (pairs: KrCalibrationPairInput[]) => {
      cleanup();
      await store.set({ pairs });
      await settle();
      document.body.append(root);
      options.requestAnimationFrame = (run) => void queued.push(run);
      preactRender(<KrCalibrationSection />, root);
    };
    afterEach(async () => {
      preactRender(null, root);
      root.remove();
      delete options.requestAnimationFrame;
      queued.length = 0;
      await settle();
    });

    it('화면이 뜨자마자 추가한 행과 고른 날짜가 남는다', async () => {
      await mount([]);
      click('추가');
      await settle();
      expect(rows()).toHaveLength(1);
      type(inputs()[0]!, '2025-09-01');
      await flush();
      expect(rows()).toHaveLength(1);
      expect(inputs()[0]!.value).toBe('2025-09-01');
    });

    it('저장된 쌍이 있어도 방금 추가한 행이 남는다', async () => {
      await mount([{ jpDate: '2025-08-01', krDate: '2026-11-10', note: '' }]);
      click('추가');
      await flush();
      expect(rows()).toHaveLength(2);
      type(inputs()[2]!, '2025-09-01');
      await flush();
      expect(inputs().map((i) => i.value)).toEqual(['2025-08-01', '2026-11-10', '2025-09-01', '']);
    });

    it('밖에서 바뀐 값(백업 복원·초기화)은 매번 입력칸에 반영한다', async () => {
      await mount([]);
      click('추가');
      await flush();
      type(inputs()[0]!, '2025-09-01'); // 반쪽 행: 저장소는 그대로 빈 목록
      await flush();
      await store.set({ pairs: [{ jpDate: '2025-08-01', krDate: '2026-11-10', note: '' }] });
      await flush();
      expect(inputs().map((i) => i.value)).toEqual(['2025-08-01', '2026-11-10']);
      await store.set({ pairs: [] });
      await flush();
      expect(rows()).toHaveLength(0);
    });
  });
});
