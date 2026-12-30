// @vitest-environment jsdom
import { render as preactRender } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { MyEvent, MyEventDraft } from '@uma/domain/training';
import type * as UiNs from '@uma/ui';

const saveNewMyEvent = vi.fn(async (e: MyEvent) => e);
const toastError = vi.fn();
const saveMyEvent = vi.fn(async () => {});
const deleteMyEvent = vi.fn(async () => {});
const ev: MyEvent = {
  id: 'myev-1',
  title: '무인도 프로젝트, 시동!',
  choices: [{ label: '간다', result: null }],
  scenarioId: 'mujinto',
  owner: { kind: 'scenario', id: null },
  trainee: null,
  picked: null,
  memo: '',
  savedAt: 'T',
  updatedAt: 'T',
};
vi.mock('./state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    state: signal({ deck: { trainee: '100101', supports: ['30001', null], parents: [] } }),
    myEvents: signal([ev, { ...ev, id: 'myev-2', title: '다른 이벤트', scenarioId: null }]),
    myEventsInDataIds: signal(new Set(['myev-2'])),
    saveNewMyEvent,
    notThisMyEvent: () => {},
    saveMyEvent,
    deleteMyEvent,
  };
});
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    names: { card: (id: string) => `카드${id}`, support: (id: string) => `서포트${id}` },
    tiers: signal(null),
    scenarios: signal([{ id: 'mujinto', nameKo: '무인도' }]),
    loadTitleLookup: () => {},
    ownerLookup: signal(null),
    loadOwnerLookup: async () => {},
  };
});

vi.mock('@uma/ui', async (orig) => ({
  ...(await orig<typeof UiNs>()),
  toast: { error: (...a: unknown[]) => toastError(...a), success: () => {}, info: () => {} },
}));

const { m } = await import('./messages.ts');
const { MyEventDialog } = await import('./MyEventDialog.tsx');
const { MyEventsList } = await import('./MyEvents.tsx');
afterEach(cleanup);

describe('내 이벤트 기록(TRN-10)', () => {
  it('저장: 초안의 제목·선택지, 고른 선택지에 읽은 결과 문구를 넣는다', async () => {
    const draft: MyEventDraft = {
      title: '처음 보는 이벤트',
      choices: [
        { label: 'A', result: null },
        { label: 'B', result: null },
      ],
      scenarioId: 'mujinto',
      owner: { kind: 'unknown', id: null },
      trainee: '100101',
      picked: null,
      results: ['「외장 탱크」의 힌트 Lv이 1 올랐다'],
    };
    const onClose = vi.fn();
    render(<MyEventDialog open draft={draft} onClose={onClose} />);
    expect((screen.getByDisplayValue('처음 보는 이벤트') as HTMLInputElement).value).toBe(
      '처음 보는 이벤트',
    );
    fireEvent.change(screen.getByLabelText('고른 선택지'), { target: { value: '1' } });
    expect((screen.getByLabelText('선택지 2 결과') as HTMLInputElement).value).toBe(
      '「외장 탱크」의 힌트 Lv이 1 올랐다',
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const saved = saveNewMyEvent.mock.calls[0]![0];
    expect(saved.choices[1]!.result).toBe('「외장 탱크」의 힌트 Lv이 1 올랐다');
    expect(saved.picked).toBe(1);
  });

  it('목록: 검색, 데이터에 생긴 기록은 "데이터에 있음"(지우지 않음), 삭제', () => {
    vi.stubGlobal('confirm', () => true);
    render(<MyEventsList />);
    expect(screen.getByText('데이터에 있음')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('내 기록 검색'), { target: { value: '무인도' } });
    expect(screen.queryByText('다른 이벤트')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '무인도 프로젝트, 시동! 삭제' }));
    expect(deleteMyEvent).toHaveBeenCalledWith('myev-1');
    vi.unstubAllGlobals();
  });
});

describe('저장 실패(리뷰 #126)', () => {
  it('저장이 실패하면 오류 안내를 띄우고 대화상자를 닫지 않는다', async () => {
    saveNewMyEvent.mockRejectedValueOnce(new Error('schema'));
    const onClose = vi.fn();
    const draft: MyEventDraft = {
      title: '실패할 이벤트',
      choices: [],
      scenarioId: null,
      owner: { kind: 'unknown', id: null },
      trainee: null,
      picked: null,
      results: [],
    };
    render(<MyEventDialog open draft={draft} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('저장하지 못했어요'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('열자마자 고치기(D156)', () => {
  it('앞에 연 기록이 보이지 않고, 바로 친 글자가 남는다', async () => {
    const root = document.body.appendChild(document.createElement('div'));
    const rec = (id: string, title: string): MyEvent => ({
      id,
      title,
      choices: [],
      scenarioId: null,
      owner: { kind: 'unknown', id: null },
      trainee: null,
      picked: null,
      memo: '',
      savedAt: 'T',
      updatedAt: 'T',
    });
    // act를 거치지 않아 effect가 돌기 전의 화면을 본다
    const show = (edit: MyEvent | null) =>
      preactRender(<MyEventDialog open={edit !== null} edit={edit} onClose={() => {}} />, root);
    const wait = () => new Promise((r) => setTimeout(r, 200));
    show(rec('a', '첫 기록'));
    await wait();
    show(null);
    await wait();
    show(rec('b', '둘째 기록'));
    const title = screen.getByLabelText<HTMLInputElement>(m.myEvents.title);
    expect(title.value).toBe('둘째 기록');
    fireEvent.input(title, { target: { value: '고친 제목' } });
    await wait();
    expect(screen.getByLabelText<HTMLInputElement>(m.myEvents.title).value).toBe('고친 제목');
    preactRender(null, root);
    root.remove();
  });
});
