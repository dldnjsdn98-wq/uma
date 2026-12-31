// @vitest-environment jsdom
/** 새 목표는 대회, 각질, 우마무스메를 한 번에 하나씩 묻는다(T30) */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { BaseData } from './data.ts';

const saveNewGoal = vi.hoisted(() => vi.fn(async (_g: unknown) => {}));
vi.mock('./actions.ts', () => ({ saveNewGoal, editGoal: vi.fn() }));
vi.mock('./data.ts', async (original) => ({
  ...(await original<object>()),
  guideRunnerIds: async () => [],
}));
vi.mock('./RunnerPicker.tsx', () => ({
  RunnerPicker: ({ onChange }: { onChange: (id: string) => void }) => (
    <button onClick={() => onChange('100101')}>스페셜 위크</button>
  ),
}));

const { GoalEditor } = await import('./GoalEditor.tsx');

const cm = (id: string, name: string, start: string, end: string) => ({
  id,
  name,
  dates: { krDate: start, krEstimated: null, jpDate: null },
  endKr: end,
  trackId: '10008',
  trackName: '교토',
  distance: 2000,
  ground: 1,
  courseKey: '10807',
});
const base = {
  competitions: [
    cm('c4', '4월 대회', '2027-04-11', '2027-04-17'),
    cm('c11', '11월 대회', '2026-11-13', '2026-11-19'),
    cm('c1', '1월 대회', '2027-01-11', '2027-01-17'),
  ],
  races: [],
  courses: {
    tracks: [{ trackId: '10008', name: '교토' }],
    items: [{ courseKey: '10807', trackId: '10008', terrain: 1, length: 2000, turn: 1, inout: 2 }],
  },
} as unknown as BaseData;

const onClose = vi.fn();
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const question = () => screen.getByRole('heading').textContent;

beforeEach(() => {
  render(<GoalEditor open goal={null} base={base} today="2026-12-30" onClose={onClose} />);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('큰 버튼만 눌러도 가장 가까운 대회의 선행 목표가 만들어진다', async () => {
  expect(question()).toContain('어느 대회를 준비할까요?');
  expect(screen.getByText('1월 대회')).toBeTruthy();
  press('이 대회로 정하기');
  expect(question()).toContain('어떤 각질로 달릴까요?');
  press('선행으로 정하기');
  expect(question()).toContain('누구를 육성할까요?');
  press('이 목표로 정하기');
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(saveNewGoal).toHaveBeenCalledWith({
    name: '1월 대회 선행',
    target: { kind: 'competition', competitionId: 'c1' },
    pace: '2',
    valuator: 'auto',
    runnerCardId: null,
  });
});

it('앞으로의 다른 대회는 누르면 바로 다음 물음으로 가고, 지난 대회는 전체 목록에만 있다', () => {
  expect(screen.queryByText('11월 대회')).toBeNull();
  press(/^4월 대회.*4월 11일$/);
  expect(question()).toContain('어떤 각질로 달릴까요?');
  // 돌아오면 고른 대회가 큰 버튼 자리에 있다
  press('이전');
  expect(screen.getByText('4월 대회').closest('button')).toBeNull();
  press('지난 대회까지 모두 보기');
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toContain(
    '11월 대회 (2026-11-13)',
  );
});

it('이전으로 돌아가도 넣은 값이 남고, 온 길로 돌아간다', async () => {
  press('조건 직접 입력하기');
  expect(question()).toContain('어떤 조건에서 달릴까요?');
  fireEvent.input(screen.getByLabelText('거리(m)'), { target: { value: '1800' } });
  press('이 조건으로 정하기');
  fireEvent.click(screen.getByRole('radio', { name: '도주' }));
  press('도주로 정하기');
  press('스페셜 위크');
  press('이전');
  press('이전');
  expect((screen.getByLabelText('거리(m)') as HTMLInputElement).value).toBe('1800');
  press('이전');
  press('조건 직접 입력하기');
  expect((screen.getByLabelText('거리(m)') as HTMLInputElement).value).toBe('1800');
  press('이 조건으로 정하기');
  press('도주로 정하기');
  press('이 목표로 정하기');
  await waitFor(() => expect(saveNewGoal).toHaveBeenCalled());
  expect(saveNewGoal.mock.calls[0]![0]).toMatchObject({
    target: { kind: 'custom', distance: 1800 },
    pace: '1',
    runnerCardId: '100101',
  });
});
