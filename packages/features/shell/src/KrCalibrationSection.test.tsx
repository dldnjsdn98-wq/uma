// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { Platform } from '@uma/platform';
import type { OffsetModel } from '@uma/domain/kr-release';
import { initRuntime, persisted, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import shell from './index.ts';
import { krCalibrationStore } from './kr-calibration.ts';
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
    expect(screen.getByText('기본보다 -10일')).toBeTruthy();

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
});
