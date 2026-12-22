// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';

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
  return {
    loadScenarioData: async () => ({
      gimmicks: [],
      scenarios: [scenario('a', 1), scenario('b', 2)],
    }),
  };
});
vi.mock('@uma/feature-shell/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { includeUnreleased: signal(true), krDates: (d: unknown) => d };
});

const { ScenarioTab } = await import('./ScenarioTab.tsx');
afterEach(cleanup);

describe('시나리오 기믹 화면(GDE-04)', () => {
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
