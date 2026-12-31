// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { GimmickEdit, UserGimmick } from '@uma/domain/guides';
import type { ScenarioGimmick } from '@uma/schema/data';
import type * as UiNs from '@uma/ui';

const actions = {
  saveEdit: vi.fn(),
  resetEdit: vi.fn(),
  saveUserGimmick: vi.fn(),
  deleteUserGimmick: vi.fn(),
};
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock('./gimmick-actions.ts', () => actions);
vi.mock('@uma/ui', async (orig) => ({ ...(await orig<typeof UiNs>()), toast }));

const { GimmickEditor } = await import('./GimmickEditor.tsx');

const gimmick: ScenarioGimmick = {
  id: 'camp',
  scenarioId: 'mujinto',
  name: '합숙',
  timing: { kind: 'turns', from: 37, to: 40 },
  choices: ['가', '나'],
  reason: '기본 이유',
  source: 'https://example.com/a',
  checkedAt: '2026-12-14',
};
const user: UserGimmick = {
  id: 'u-1',
  scenarioId: 'mujinto',
  name: '내 기믹',
  timing: { kind: 'turns', from: 3, to: 5 },
  choices: [{ text: '갑', hidden: true }],
  reason: '내 이유',
  memo: '내 메모 글',
};

const type = (label: string, value: string) => {
  const el = screen.getByLabelText(label);
  fireEvent.input(el, { target: { value } });
  fireEvent.change(el, { target: { value } });
};
const pick = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string, i = 0) => fireEvent.click(screen.getAllByRole('button', { name })[i]!);
const texts = () =>
  screen.getAllByLabelText(/^추천 선택 \d$/).map((e) => (e as HTMLInputElement).value);

describe('기믹 편집(GDE-04)', () => {
  let onClose: ReturnType<typeof vi.fn<() => void>>;
  beforeEach(() => {
    vi.resetAllMocks();
    onClose = vi.fn();
  });
  afterEach(cleanup);
  const open = (target: Parameters<typeof GimmickEditor>[0]['target']) =>
    render(<GimmickEditor target={target} onClose={onClose} />);

  it('대상이 없으면 닫혀 있다', () => {
    open(null);
    expect(screen.queryByTestId('gimmick-editor')).toBeNull();
  });

  it('기본 기믹: 순서·숨김·추가·빼기를 저장값에 담고 빈 선택은 뺀다', async () => {
    open({ kind: 'default', gimmick, edit: null });
    expect(screen.queryByLabelText('기믹 이름')).toBeNull();
    expect(screen.queryByRole('button', { name: '기본값으로' })).toBeNull();
    expect(screen.getByText('기본 추천: 가, 나')).toBeTruthy();
    click('아래로');
    expect(texts()).toEqual(['나', '가']);
    click('위로', 1);
    expect(texts()).toEqual(['가', '나']);
    click('아래로');
    fireEvent.click(screen.getAllByLabelText('숨김')[1]!);
    click('선택 추가');
    type('추천 선택 3', ' 다 ');
    click('선택 추가');
    type('내 메모', ' 메모 ');
    click('저장');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(actions.saveEdit).toHaveBeenCalledWith('mujinto/camp', {
      choices: [
        { text: '나', hidden: false },
        { text: '가', hidden: true },
        { text: '다', hidden: false },
      ],
      reason: null, // 기본 이유와 같으면 저장하지 않는다
      memo: '메모',
      base: { choices: ['가', '나'], reason: '기본 이유' },
    });
    expect(toast.success).toHaveBeenCalledWith('저장했어요');
  });

  it('기본 기믹: 고친 적이 있으면 그 값과 base를 이어 쓰고, 되돌릴 수 있다', async () => {
    const edit: GimmickEdit = {
      choices: [{ text: '라', hidden: false }],
      reason: '고친 이유',
      memo: '',
      base: { choices: ['옛것'], reason: '옛 이유' },
    };
    open({ kind: 'default', gimmick, edit });
    type('이유 한 줄', '새 이유 ');
    click('선택 빼기');
    click('저장');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(actions.saveEdit).toHaveBeenCalledWith('mujinto/camp', {
      choices: [],
      reason: '새 이유',
      memo: '',
      base: edit.base,
    });
    click('기본값으로');
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    expect(actions.resetEdit).toHaveBeenCalledWith('mujinto/camp');
    expect(toast.success).toHaveBeenLastCalledWith('기본값으로 되돌렸어요');
  });

  it('새 기믹: 이름이 있어야 저장하고, 시작·끝 턴이 뒤바뀌면 바로잡는다', async () => {
    open({ kind: 'user', gimmick: null, scenarioId: 'larc' });
    const save = () => screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;
    expect(save().disabled).toBe(true);
    expect(screen.queryByRole('button', { name: '삭제' })).toBeNull();
    type('기믹 이름', ' 새것 ');
    expect(save().disabled).toBe(false);
    pick('시작 턴', '9');
    pick('끝 턴', '4');
    click('저장');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(actions.saveUserGimmick).toHaveBeenCalledWith({
      id: undefined,
      scenarioId: 'larc',
      name: '새것',
      timing: { kind: 'turns', from: 4, to: 9 },
      choices: [],
      reason: '',
      memo: '',
    });
  });

  it('내 기믹: 저장된 값에서 시작하고 지울 수 있다', async () => {
    open({ kind: 'user', gimmick: user, scenarioId: 'other' });
    click('저장');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(actions.saveUserGimmick).toHaveBeenCalledWith(user);
    click('삭제');
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    expect(actions.deleteUserGimmick).toHaveBeenCalledWith('u-1');
    expect(toast.success).toHaveBeenLastCalledWith('삭제했어요');
  });

  it('저장이 끝나기 전에 다시 눌러도 한 번만 저장하고, 실패하면 다시 저장할 수 있다', async () => {
    let fail: (e: Error) => void = () => {};
    actions.saveUserGimmick.mockImplementationOnce(() => new Promise((_, r) => void (fail = r)));
    open({ kind: 'user', gimmick: null, scenarioId: 'larc' });
    type('기믹 이름', '새것');
    const save = () => screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;
    await waitFor(() => expect(save().disabled).toBe(false));
    click('저장');
    click('저장'); // 버튼이 다시 그려지기 전의 두 번째 누름
    await waitFor(() => expect(save().disabled).toBe(true));
    expect(actions.saveUserGimmick).toHaveBeenCalledOnce();
    fail(new Error('저장소'));
    await waitFor(() => expect(save().disabled).toBe(false));
    click('저장');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(actions.saveUserGimmick).toHaveBeenCalledTimes(2);
  });

  it('그 턴에 할 행동: 추천과 대안을 고르고, 기본과 같으면 저장하지 않는다', async () => {
    const turnActions: ScenarioGimmick['actions'] = [{ kind: 'outing' }, { kind: 'rest' }];
    const saved = (i: number) => actions.saveEdit.mock.calls[i]![1] as GimmickEdit;
    open({ kind: 'default', gimmick: { ...gimmick, actions: turnActions }, edit: null });
    const value = (label: string) => (screen.getByLabelText(label) as HTMLSelectElement).value;
    expect([value('그 턴에 할 행동'), value('안 되면')]).toEqual(['outing', 'rest']);
    click('저장');
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(saved(0).actions).toBeUndefined();
    pick('그 턴에 할 행동', 'training:speed');
    await waitFor(() => expect(value('그 턴에 할 행동')).toBe('training:speed'));
    pick('안 되면', '');
    await waitFor(() => expect(value('안 되면')).toBe(''));
    click('저장');
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    expect(saved(1).actions).toEqual([{ kind: 'training', stat: 'speed' }]);
    pick('그 턴에 할 행동', '');
    await waitFor(() => expect(screen.queryByLabelText('안 되면')).toBeNull());
    click('저장');
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(3));
    expect(saved(2).actions).toEqual([]);
  });

  it('화면 기믹에는 행동 칸이 없다', () => {
    const timing = { kind: 'screen', screen: 'facility' } as const;
    open({ kind: 'default', gimmick: { ...gimmick, timing }, edit: null });
    expect(screen.queryByLabelText('그 턴에 할 행동')).toBeNull();
  });

  it('선택은 6개까지만 추가한다', () => {
    open({ kind: 'default', gimmick, edit: null });
    for (let i = 0; i < 4; i++) click('선택 추가');
    expect(texts()).toHaveLength(6);
    expect((screen.getByRole('button', { name: '선택 추가' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('저장·되돌리기·삭제가 실패하면 알리고 닫지 않는다', async () => {
    const edit: GimmickEdit = {
      choices: [],
      reason: null,
      memo: '',
      base: { choices: [], reason: '' },
    };
    for (const f of Object.values(actions)) f.mockRejectedValue(new Error('저장소'));
    const { rerender } = open({ kind: 'default', gimmick, edit });
    click('저장');
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    click('기본값으로');
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    rerender(
      <GimmickEditor target={{ kind: 'user', gimmick: user, scenarioId: 'x' }} onClose={onClose} />,
    );
    await waitFor(() => screen.getByRole('button', { name: '삭제' }));
    click('삭제');
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(3));
    expect(toast.error).toHaveBeenLastCalledWith('저장하지 못했어요. 다시 눌러 주세요');
    expect(toast.success).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
