// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import { deleteGoals, goalState } from './actions.ts';
import { DeleteDialog } from './DeleteDialog.tsx';
import { addGoal, createGoal } from './model.ts';
import { goalStore } from './store.ts';

type RuntimePlatform = Parameters<typeof initRuntime>[0]['platform'];
const backend = createMemoryBackend();
const storage = createStorage(backend);
const names = () => goalState.value.value.goals.map((g) => g.name).join('');
const undo = () => toast.visible.value.at(-1)!.action!.onClick();

describe('목표 삭제 창', () => {
  beforeAll(async () => {
    initRuntime({ storage, platform: { has: () => false } as unknown as RuntimePlatform });
    await storage.register([goalStore]);
  });
  beforeEach(async () => {
    toast.clear();
    await goalState.set({ activeId: null, goals: [] });
    for (const name of 'abc')
      await goalState.update((s) =>
        addGoal(
          s,
          createGoal(
            { name, pace: '2', target: { kind: 'competition', competitionId: 'cm39' } },
            '2026-12-24T00:00:00.000Z',
          ),
        ),
      );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });
  const open = () => {
    const { goals } = goalState.value.value;
    render(<DeleteDialog goals={goals} current={goals.at(-1)!} onClose={() => {}} />);
  };

  it('지금 목표가 골라져 있고, 더 골라 한 번에 지우고 한 번에 되돌린다', async () => {
    const before = goalState.value.value;
    open();
    expect(screen.getByRole('checkbox', { name: 'c' })).toHaveProperty('checked', true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'a' }));
    fireEvent.click(screen.getByRole('button', { name: '2개 삭제' }));
    await waitFor(() => expect(toast.visible.value).toHaveLength(1));
    expect(names()).toBe('b');
    expect(toast.visible.value[0]!.message).toBe('목표 2개를 삭제했어요');
    undo();
    await waitFor(() => expect(names()).toBe('abc'));
    // 저장된 값도 같다
    await goalState.reload();
    expect(goalState.value.value).toEqual(before);
  });

  it('모두 풀면 삭제할 수 없고, 모두 선택하면 전부 지운다', () => {
    open();
    fireEvent.click(screen.getByRole('checkbox', { name: 'c' }));
    expect(screen.getByRole('button', { name: '삭제' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('checkbox', { name: '모두 선택' }));
    expect(screen.getByRole('button', { name: '3개 삭제' })).toHaveProperty('disabled', false);
  });

  it('목표가 하나면 고르는 목록 없이 묻는다', () => {
    const goal = goalState.value.value.goals[0]!;
    render(<DeleteDialog goals={[goal]} current={goal} onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: "'a' 목표를 삭제할까요?" })).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('되돌리기를 저장하지 못하면 다시 누를 수 있다', async () => {
    await deleteGoals([goalState.value.value.goals[0]!.id]);
    const update = vi.spyOn(goalState, 'update').mockRejectedValueOnce(new Error('full'));
    undo();
    await waitFor(() => expect(toast.visible.value.at(-1)!.tone).toBe('danger'));
    expect(names()).toBe('bc');
    update.mockRestore();
    undo();
    await waitFor(() => expect(names()).toBe('abc'));
  });

  it('다음 삭제를 저장하지 못해도 앞의 되돌리기는 쓰던 목표까지 되돌린다(D260)', async () => {
    const before = goalState.value.value;
    const [a, b, c] = before.goals.map((g) => g.id);
    await deleteGoals([c!]);
    const first = toast.visible.value.at(-1)!.action!;
    expect(goalState.value.value.activeId).toBe(a);
    vi.spyOn(goalState, 'update').mockRejectedValueOnce(new Error('full'));
    await deleteGoals([a!]);
    expect(goalState.value.value.goals.map((g) => g.id)).toEqual([a, b]);
    first.onClick();
    await waitFor(() => expect(goalState.value.value).toEqual(before));
  });

  it('두 되돌리기를 기다리지 않고 잇달아 눌러도 모두 돌아온다', async () => {
    const before = goalState.value.value;
    const [a, , c] = before.goals.map((g) => g.id);
    await deleteGoals([c!]);
    await deleteGoals([a!]);
    const [one, two] = toast.visible.value.map((t) => t.action!);
    two!.onClick();
    one!.onClick();
    await waitFor(() => expect(goalState.value.value).toEqual(before));
    await goalState.reload();
    expect(goalState.value.value).toEqual(before);
  });

  it('다른 탭이 만들거나 고친 목표를 지우기와 되돌리기가 없애지 않는다(D285)', async () => {
    const tab = createStorage(backend);
    await tab.register([goalStore]);
    const other = tab.single(goalStore);
    const [a, b, c] = goalState.value.value.goals;
    await other.update((s) => ({
      ...s,
      goals: s.goals.map((g) => (g.id === a!.id ? { ...g, name: 'A' } : g)),
    }));
    await deleteGoals([a!.id]);
    expect((await other.get()).goals.map((g) => g.name)).toEqual(['b', 'c']);
    // 되돌리기 전에 다른 탭이 새 목표를 만들었다. 이 화면은 아직 모른다
    await other.update((s) => addGoal(s, { ...b!, id: 'new', name: 'n' }));
    expect(names()).toBe('bc');
    undo();
    await waitFor(() => expect(names()).toBe('Abcn'));
    expect(await other.get()).toEqual(goalState.value.value);
    expect(goalState.value.value.goals[2]!.id).toBe(c!.id);
  });
});
