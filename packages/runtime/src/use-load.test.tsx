// @vitest-environment jsdom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLoad, type LoadState } from './use-load.ts';

/** 부른 순서대로 밖에서 끝낼 수 있는 읽기 */
function controlled() {
  const calls: { resolve: (v: string) => void; reject: (e: unknown) => void }[] = [];
  const load = vi.fn(
    () => new Promise<string>((resolve, reject) => void calls.push({ resolve, reject })),
  );
  return { load, calls };
}

/** 읽기를 끝내고 그 결과가 화면 상태에 반영될 때까지 기다린다 */
const settle = (finish: () => void) =>
  act(async () => {
    finish();
    await Promise.resolve();
  });

describe('useLoad', () => {
  let root: HTMLElement;
  let state: LoadState<string>;
  let renders: number;

  beforeEach(() => {
    root = document.createElement('div');
    renders = 0;
  });
  afterEach(() => act(() => render(null, root)));

  const mount = (load: () => Promise<string>) => {
    // 렌더마다 새 함수를 넘긴다(화면에서 인라인 함수를 쓰는 경우)
    const Probe = () => {
      renders++;
      state = useLoad(() => load());
      return null;
    };
    return act(() => render(<Probe />, root));
  };

  it('열릴 때 한 번 읽고 값을 준다', async () => {
    const { load, calls } = controlled();
    await mount(load);
    expect(state).toEqual({ retry: expect.any(Function) });
    await settle(() => calls[0]!.resolve('값'));
    expect(state).toMatchObject({ data: '값' });
    expect(state.error).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('실패하면 오류를 주고, 다시 시도하면 비운 뒤 다시 읽는다', async () => {
    const { load, calls } = controlled();
    await mount(load);
    const failure = new Error('끊김');
    await settle(() => calls[0]!.reject(failure));
    expect(state.error).toBe(failure);
    expect(state.data).toBeUndefined();

    await act(() => state.retry());
    expect(state.error).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(2);
    await settle(() => calls[1]!.resolve('값'));
    expect(state).toMatchObject({ data: '값' });
  });

  it('다시 시도한 뒤에 온 이전 결과는 버린다', async () => {
    const { load, calls } = controlled();
    await mount(load);
    await act(() => state.retry());
    await settle(() => calls[0]!.resolve('이전'));
    expect(state.data).toBeUndefined();
    await settle(() => calls[1]!.resolve('새 값'));
    expect(state.data).toBe('새 값');
  });

  it('화면이 닫힌 뒤에 온 결과는 버린다', async () => {
    const { load, calls } = controlled();
    await mount(load);
    await act(() => render(null, root));
    const before = renders;
    await settle(() => calls[0]!.resolve('값'));
    expect(renders).toBe(before);
    expect(state.data).toBeUndefined();
  });
});
