// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';

vi.mock('@uma/feature-deck/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    deckSelection: signal({
      trainee: '100101',
      mainDeck: ['30010', '30011', null, null, null, null],
      factorDeck: [null, null, null, null, null, null],
    }),
  };
});
vi.mock('@uma/feature-planner/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    plannerTrainings: signal([
      { index: 0, depth: 0, trainee: '100201', parents: ['100301', '100401'] },
    ]),
  };
});
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { catalog: signal(null) };
});

const { DeckDialog } = await import('./DeckDialog.tsx');

describe('육성 시작: 덱·가계도에서 불러오기', () => {
  it('출처를 고르면 칸이 채워지고 시작하면 그 덱이 나간다', () => {
    const onSave = vi.fn();
    render(<DeckDialog open initial={null} onClose={() => {}} onSave={onSave} />);
    const select = screen.getByLabelText('불러오기') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['', 'main', 'factor', 'plan:0']);
    fireEvent.change(select, { target: { value: 'main' } });
    fireEvent.change(select, { target: { value: 'plan:0' } });
    fireEvent.click(screen.getByRole('button', { name: '시작' }));
    expect(onSave).toHaveBeenCalledWith({
      scenario: null,
      trainee: '100201',
      supports: ['30010', '30011', null, null, null, null],
      parents: ['100301', '100401'],
    });
  });
});
