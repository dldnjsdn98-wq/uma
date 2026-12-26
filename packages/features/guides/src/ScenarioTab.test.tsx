// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Signal } from '@preact/signals';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';

vi.mock('./gimmick-actions.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { gimmickEdits: signal({ value: { edits: {}, added: [] } }) };
});
vi.mock('./data.ts', () => {
  const scenario = (id: string, order: number) => ({
    id,
    nameKo: id.toUpperCase(),
    order,
    dates: { krDate: '2020-01-01' },
  });
  const gimmick = (id: string, checkedAt: string) => ({
    id,
    scenarioId: 'c',
    name: id,
    timing: { kind: 'turns', from: 1, to: 1 },
    choices: ['x'],
    reason: 'r',
    source: 'https://example.com',
    checkedAt,
  });
  return {
    loadScenarioData: async () => ({
      gimmicks: [gimmick('출시 전 확인', '2019-12-31'), gimmick('출시 뒤 확인', '2020-01-01')],
      scenarios: [scenario('a', 1), scenario('b', 2), scenario('c', 0)],
    }),
  };
});
vi.mock('@uma/feature-shell/selectors', async () => {
  const { signal } = await import('@preact/signals');
  /** 일정 보정 흉내: 값이 있으면 모든 시나리오의 예상일을 그 날짜로 옮긴다 */
  const moved = signal<string | null>(null);
  return {
    includeUnreleased: signal(true),
    moved,
    krDates: (d: object) => (moved.value ? { krDate: null, krEstimated: moved.value } : d),
  };
});

const { includeUnreleased, moved } = (await import('@uma/feature-shell/selectors')) as unknown as {
  includeUnreleased: Signal<boolean>;
  moved: Signal<string | null>;
};
const { ScenarioTab } = await import('./ScenarioTab.tsx');
afterEach(() => {
  cleanup();
  moved.value = null;
  includeUnreleased.value = true;
});

describe('시나리오 기믹 화면(GDE-04)', () => {
  it('화면을 연 채 일정 보정이 바뀌면 나온 시나리오 목록도 바뀐다(6-B3)', async () => {
    includeUnreleased.value = false;
    render(<ScenarioTab scenarioId="a" />);
    expect(await screen.findByText('A 기믹 공략이 아직 없어요')).toBeTruthy();
    await act(async () => void (moved.value = '2999-01-01'));
    expect(screen.queryByText('A 기믹 공략이 아직 없어요')).toBeNull();
  });

  it('한국 출시 전에 확인한 기믹에만 "일본 서버 기준"을 적는다', async () => {
    render(<ScenarioTab scenarioId="c" />);
    const row = async (name: string) => (await screen.findByText(name)).closest('li')!.textContent;
    expect(await row('출시 전 확인')).toContain('일본 서버 기준');
    expect(await row('출시 뒤 확인')).not.toContain('일본 서버 기준');
  });

  it('편집 패널을 연 채 시나리오를 바꾸면 패널을 닫는다(이전 시나리오에 저장하지 않게)', async () => {
    const { rerender } = render(<ScenarioTab scenarioId="a" />);
    fireEvent.click(await screen.findByRole('button', { name: '기믹 추가' }));
    expect(await screen.findByTestId('gimmick-editor')).toBeTruthy();
    rerender(<ScenarioTab scenarioId="b" />);
    expect(await screen.findByText('B 기믹 공략이 아직 없어요')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('gimmick-editor')).toBeNull());
    // 돌아와도 다시 열리지 않는다
    rerender(<ScenarioTab scenarioId="a" />);
    expect(await screen.findByText('A 기믹 공략이 아직 없어요')).toBeTruthy();
    expect(screen.queryByTestId('gimmick-editor')).toBeNull();
  });
});
