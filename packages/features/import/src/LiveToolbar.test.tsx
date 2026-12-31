// @vitest-environment jsdom
/** 실시간 가져오기 연결 버튼(D100): 빠르게 두 번 눌러도 함께 쓰는 화면 공유를 끄지 않는다 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { endedEmitter, type FrameSource } from '@uma/capture';
import { initRuntime, intents } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';

vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (s: string) => s,
  frameAnalyzerClient: () => ({ reset() {}, release() {} }),
}));
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => null }));
/** 이름 사전 읽기: 풀어 줄 때까지 기다린다 */
const dictionary = vi.hoisted(() => ({ wait: Promise.resolve() }));
vi.mock('./live-dictionaries.ts', () => ({
  factorDictionary: async () => (await dictionary.wait, []),
  supportNameList: async () => [],
}));

const { LiveToolbar } = await import('./LiveToolbar.tsx');
const { session, stopLive } = await import('./live-state.ts');
const { liveStore } = await import('./live-store.ts');
const { m } = await import('./messages.ts');

/** 안드로이드처럼 공유가 하나인 화면: 소스를 여러 번 받아도 하나를 멈추면 모두 끝난다 */
const share = { starts: 0, stops: 0, ends: new Set<() => void>() };
function sharedSource(label: string): FrameSource {
  const e = endedEmitter();
  let wake = () => {};
  const end = () => {
    e.fire('stopped');
    wake();
  };
  share.ends.add(end);
  return {
    kind: 'android',
    label,
    // eslint-disable-next-line require-yield
    async *frames() {
      await new Promise<void>((r) => (wake = r));
    },
    stop() {
      if (!share.ends.has(end)) return;
      share.stops++;
      for (const f of [...share.ends]) {
        share.ends.delete(f);
        f();
      }
    },
    onEnded: e.on,
  };
}

const capture = {
  picker: 'browser' as 'browser' | 'app',
  rememberedName: null as string | null,
  /** 다음 start가 돌려줄 것(없으면 새 소스) */
  result: undefined as null | undefined,
  listSources: async () => [{ id: 'w1', name: '다른 창' }],
  start: async (_id?: string, o?: { label?: string }) => {
    share.starts++;
    await new Promise((r) => setTimeout(r, 5));
    return capture.result === null ? null : sharedSource(o?.label ?? '폰 화면');
  },
  remembered: async () => capture.rememberedName,
  forget: async () => {},
};
const files = { open: vi.fn(async () => [] as File[]) };

type Runtime = Parameters<typeof initRuntime>[0];
beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  const platform = { kind: 'web', has: () => true, capture, files } as unknown;
  initRuntime({ storage, platform: platform as Runtime['platform'] });
  await storage.register([liveStore]);
});
beforeEach(() => {
  Object.assign(share, { starts: 0, stops: 0 });
  share.ends.clear();
  Object.assign(capture, { picker: 'browser', rememberedName: null, result: undefined });
  dictionary.wait = Promise.resolve();
});
afterEach(() => {
  stopLive();
  cleanup();
});

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
/** 화면이 다시 그려지기 전에 이어서 두 번 누른다 */
const doubleClick = (el: Element) =>
  act(async () => {
    fireEvent.click(el);
    fireEvent.click(el);
  });

describe('연결 버튼', () => {
  it('화면 공유를 빠르게 두 번 눌러도 한 번만 요청하고, 다른 기능이 함께 쓰는 공유를 끄지 않는다', async () => {
    const training = sharedSource('육성 도우미');
    let trainingEnded = false;
    training.onEnded?.(() => (trainingEnded = true));
    let ready = () => {};
    dictionary.wait = new Promise<void>((r) => (ready = r));

    render(<LiveToolbar />);
    const shareButton = button(m.live.share);
    await doubleClick(shareButton);
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    // 이름 사전을 읽는 동안에도 다시 눌러 보고, 진행 중임을 보인다
    expect(button(m.live.share).disabled).toBe(true);
    expect(button(m.live.share).getAttribute('aria-busy')).toBe('true');
    expect(button(m.live.video).disabled).toBe(true);
    await doubleClick(shareButton);
    await act(async () => ready());
    await waitFor(() => expect(session.value).not.toBeNull());
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));

    expect(share).toMatchObject({ starts: 1, stops: 0 });
    expect(trainingEnded).toBe(false);
    expect(session.value).not.toBeNull();
  });

  it('연결이 끝난 직후 옛 버튼에 들어온 누름도 다시 요청하지 않는다', async () => {
    render(<LiveToolbar />);
    const click = button(m.live.share);
    await act(async () => {
      fireEvent.click(click);
      await vi.waitFor(() => expect(session.value).not.toBeNull());
      fireEvent.click(click);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(share).toMatchObject({ starts: 1, stops: 0 });
  });

  it('허락을 거절하면 다시 누를 수 있다', async () => {
    capture.result = null;
    render(<LiveToolbar />);
    await doubleClick(button(m.live.share));
    await waitFor(() => expect(button(m.live.share).disabled).toBe(false));
    expect(share.starts).toBe(1);
    capture.result = undefined;
    await act(async () => void fireEvent.click(button(m.live.share)));
    await waitFor(() => expect(session.value).not.toBeNull());
  });

  it('데스크톱: 기억한 창을 두 번 눌러도 한 번만 연결하고 창 고르기를 띄우지 않는다', async () => {
    Object.assign(capture, { picker: 'app', rememberedName: '우마무스메' });
    render(<LiveToolbar />);
    const name = m.live.connectRemembered('우마무스메');
    await waitFor(() => expect(button(name)).toBeTruthy());
    await doubleClick(button(name));
    await waitFor(() => expect(session.value).not.toBeNull());
    expect(share).toMatchObject({ starts: 1, stops: 0 });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('지금 화면 저장', () => {
  it('누를 때만 보관함으로 보내고, 받은 화면이 없으면 보내지 않는다', async () => {
    const added = vi.fn(async (_p: { image: Blob; name?: string }) => ({ id: 's1' }));
    const off = intents.register('test', { 'screens.add': added });
    const { connectWith } = await import('./connect.ts');
    render(<LiveToolbar />);
    expect(screen.queryByRole('button', { name: m.live.snapshot.action })).toBeNull();
    await act(async () => void (await connectWith(async () => sharedSource('창'))));
    const press = () => act(async () => void fireEvent.click(button(m.live.snapshot.action)));
    await press();
    expect(added).not.toHaveBeenCalled();

    const image = new Blob(['png'], { type: 'image/png' });
    const keeper = session.value!.keeper;
    keeper.save = async (put) => (await put(image), { status: 'saved', ageMs: 0, exact: true });
    await press();
    expect(added.mock.calls).toEqual([[{ image, name: m.live.snapshot.name }]]);
    const close = vi.spyOn(keeper, 'close');
    act(() => stopLive());
    expect(close).toHaveBeenCalled();
    off();
  });

  it('녹화 영상에는 단추가 없다', async () => {
    const { connectWith } = await import('./connect.ts');
    render(<LiveToolbar />);
    await act(
      async () => void (await connectWith(async () => ({ ...sharedSource('v'), kind: 'video' }))),
    );
    expect(button(m.live.disconnect)).toBeTruthy();
    expect(screen.queryByRole('button', { name: m.live.snapshot.action })).toBeNull();
  });
});

describe('소스 바꾸기', () => {
  it('이미 연결돼 있어도 다른 창으로 바꿀 수 있다', async () => {
    const { connectWith } = await import('./connect.ts');
    const a = { ...sharedSource('창 1'), stop: vi.fn() };
    await connectWith(async () => a);
    expect(session.value?.source).toBe(a);
    const b = { ...sharedSource('창 2'), stop: vi.fn() };
    expect(await connectWith(async () => b)).toBe('started');
    expect(session.value?.source).toBe(b);
    expect(a.stop).toHaveBeenCalled();
    expect(b.stop).not.toHaveBeenCalled();
  });
});
