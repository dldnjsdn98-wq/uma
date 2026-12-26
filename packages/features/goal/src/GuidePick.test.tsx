// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { Goal } from '@uma/schema/goal';

const editGoal = vi.fn(async (_id: string, _patch: (g: Goal) => Goal) => {});
vi.mock('./actions.ts', () => ({ editGoal, saveFailed: vi.fn() }));
vi.mock('./data.ts', () => {
  const guide = (key: string, title: string, paces: string[]) => ({
    key,
    title,
    eventId: 'cm1',
    groups: paces.map((pace) => ({ id: `g${pace}`, pace, presets: [] })),
    runners: [],
  });
  return {
    goalGuides: async () => [guide('cm1/a', '공략 A', ['3']), guide('cm1/b', '공략 B', ['2', '3'])],
  };
});
const { GuidePick } = await import('./GuidePick.tsx');

const goal = (over: Partial<Goal>) =>
  ({
    id: 'g1',
    target: { kind: 'competition', competitionId: 'cm1' },
    pace: '3',
    ...over,
  }) as Goal;
const select = async () =>
  (await screen.findByRole('combobox', { name: '목표에 쓸 공략' })) as HTMLSelectElement;

describe('목표에 쓸 공략 고르기', () => {
  afterEach(cleanup);

  it('고르지 않았으면 지금 쓰는 공략을 보이고, 고르면 목표에 저장한다', async () => {
    render(<GuidePick goal={goal({})} used="cm1/a" />);
    expect((await select()).value).toBe('cm1/a');
    fireEvent.change(await select(), { target: { value: 'cm1/b' } });
    expect(editGoal).toHaveBeenCalledTimes(1);
    const [id, patch] = editGoal.mock.calls[0]!;
    expect(id).toBe('g1');
    expect(patch(goal({})).guideKey).toBe('cm1/b');
  });

  it('고른 공략을 보인다', async () => {
    render(<GuidePick goal={goal({ guideKey: 'cm1/b' })} used="cm1/a" />);
    expect((await select()).value).toBe('cm1/b');
  });

  it('그 각질의 공략이 하나뿐이면 보이지 않는다', async () => {
    const { rerender } = render(<GuidePick goal={goal({})} used="cm1/a" />);
    await select();
    rerender(<GuidePick goal={goal({ pace: '2' })} used="cm1/b" />);
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  });
});
