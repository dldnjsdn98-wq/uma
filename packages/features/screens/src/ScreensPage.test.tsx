// @vitest-environment jsdom
/** 보관함 화면의 동작(저장소는 메모리, 이미지 해석은 흉내) */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { getStorage, initRuntime, intents } from '@uma/runtime';
import { createMemoryBackend, createStorage, mediaOf } from '@uma/storage';
import { toast } from '@uma/ui';
import ScreensPage from './ScreensPage.tsx';
import { entries } from './state.ts';
import { folderImportStore, ownerOf, screensStore, type ScreenItem } from './store.ts';

// jsdom의 Blob은 structuredClone(메모리 저장소의 복사)을 거치면 Blob이 아니게 된다: node 것을 쓴다
await vi.hoisted(async () => {
  const node = 'node:buffer';
  const { Blob, File } = (await import(node)) as typeof globalThis;
  Object.assign(globalThis, { Blob, File });
});

type Platform = Parameters<typeof initRuntime>[0]['platform'];

const openFiles = vi.fn<() => Promise<File[]>>(async () => []);
const folders = { get: vi.fn(), choose: vi.fn(), open: vi.fn() };
let desktop = false;
const platform = {
  kind: 'web',
  has: (c: string) => desktop && c === 'folderWatch',
  files: { open: openFiles },
  get folders() {
    return desktop ? folders : undefined;
  },
} as unknown as Platform;

const png = (name: string) => new File([`img:${name}`], name, { type: 'image/png' });
const items = () => getStorage().keyed(screensStore);
const values = async () => (await items().list()).map((e) => e.value);

/** 사진 세 장: 셋째가 가장 새것 */
const SEED: Partial<ScreenItem>[] = [
  { name: '첫째', tags: ['인자', '비교'], memo: '메모 하나' },
  { name: '둘째', tags: ['인자'] },
  { name: '', width: 1920, height: 1080, size: 3 * 1024 * 1024 },
];
async function seed(list = SEED) {
  for (const [i, over] of list.entries()) {
    const id = `s${i + 1}`;
    const info = await mediaOf(getStorage()).put(png(id), { owner: ownerOf(id) });
    await items().put(id, {
      mediaId: info.id,
      name: '',
      createdAt: `2026-01-0${i + 1}T03:00:00.000Z`,
      tags: [],
      memo: '',
      width: 540,
      height: 1170,
      size: 2000,
      source: 'file',
      ...over,
    });
  }
  await waitFor(() => expect(entries.value).toHaveLength(list.length));
}

const step = (fn: () => unknown) => act(async () => void (await fn()));
const button = (name: string | RegExp, root: HTMLElement = document.body) =>
  within(root).getByRole('button', { name });
const click = (el: Element) => step(() => fireEvent.click(el));
const tiles = () =>
  screen
    .queryAllByTestId('screens-tile')
    .map((t) => t.querySelector('img')?.getAttribute('alt') ?? t.textContent);
const tile = (i: number) => within(screen.getAllByTestId('screens-tile')[i]!).getByRole('button');
const open = () => step(() => render(<ScreensPage />));
const blurWith = (el: HTMLElement, value: string) =>
  step(() => {
    el.focus();
    fireEvent.input(el, { target: { value } });
    el.blur();
  });

const backend = createMemoryBackend();
beforeAll(async () => {
  const storage = createStorage(backend);
  await storage.register([screensStore, folderImportStore]);
  initRuntime({ storage, platform });
});
beforeEach(() => {
  desktop = false;
  let n = 0;
  vi.stubGlobal('createImageBitmap', async () => ({ width: 540, height: 1170, close() {} }));
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({ drawImage() {} });
      convertToBlob = async () => new Blob(['thumb'], { type: 'image/webp' });
    },
  );
  URL.createObjectURL = vi.fn(() => `blob:t${++n}`);
  URL.revokeObjectURL = vi.fn();
  for (const kind of ['success', 'error'] as const)
    vi.spyOn(toast, kind).mockImplementation(() => 0 as never);
});
afterEach(async () => {
  cleanup();
  for (const { id, value } of await items().list()) {
    await items().delete(id);
    await mediaOf(getStorage()).release(value.mediaId, ownerOf(id));
  }
  await getStorage().single(folderImportStore).set({ enabled: false, seen: [] });
  await waitFor(() => expect(entries.value).toHaveLength(0));
  vi.unstubAllGlobals();
});

describe('추가', () => {
  it('빈 보관함에서는 [추가] 하나만 두고, 고른 파일을 넣는다', async () => {
    await open();
    expect(screen.getByText('보관한 사진이 없어요')).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    openFiles.mockResolvedValueOnce([
      png('a.png'),
      new File(['x'], 'b.txt', { type: 'text/plain' }),
    ]);
    await click(button('추가'));
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(toast.success).toHaveBeenCalledWith('1장 추가됨');
    expect(toast.error).toHaveBeenCalledWith('1장은 이미지가 아니라서 건너뛰었어요');
    expect(await values()).toMatchObject([{ name: 'a.png', source: 'file' }]);
    expect(openFiles).toHaveBeenCalledWith({
      filters: [
        { name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'] },
      ],
      multiple: true,
    });
  });

  it('이미지를 붙여 넣으면 넣고, 글자 붙여넣기는 건드리지 않는다', async () => {
    await open();
    const paste = (files: File[]) => {
      const e = new Event('paste', { bubbles: true, cancelable: true });
      Object.assign(e, { clipboardData: { files } });
      document.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(paste([])).toBe(false);
    expect(paste([png('image.png')])).toBe(true);
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(await values()).toMatchObject([{ name: '', source: 'paste' }]);
  });

  it('파일을 끌어오면 안내를 보이고 놓으면 넣는다', async () => {
    await open();
    const page = document.querySelector('.screens-page')!;
    const drag = (type: string, types: string[], files: File[] = []) =>
      step(() => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(e, { dataTransfer: { types, files, dropEffect: 'none' } });
        page.dispatchEvent(e);
      });
    await drag('dragover', ['text/plain']);
    expect(screen.queryByText('놓아서 추가')).toBeNull();
    await drag('dragover', ['Files']);
    expect(screen.getByText('놓아서 추가')).toBeTruthy();
    await drag('dragleave', ['Files']);
    expect(screen.queryByText('놓아서 추가')).toBeNull();
    await drag('dragover', ['Files']);
    await drag('drop', ['Files'], [png('c.png')]);
    expect(screen.queryByText('놓아서 추가')).toBeNull();
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(await values()).toMatchObject([{ name: 'c.png', source: 'drop' }]);
  });
});

describe('실패 알림', () => {
  it('저장 공간이 모자라면 이미지가 아니라고 하지 않는다', async () => {
    await open();
    vi.spyOn(backend, 'put').mockRejectedValueOnce(
      new DOMException('가득 참', 'QuotaExceededError'),
    );
    openFiles.mockResolvedValueOnce([png('a.png')]);
    await click(button('추가'));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('사진을 저장하지 못했어요. 저장 공간을 확인하세요'),
    );
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it('삭제하지 못하면 삭제 실패라고 알린다', async () => {
    await seed();
    await open();
    await click(tile(1));
    await click(button('삭제', screen.getByRole('dialog')));
    vi.spyOn(backend, 'delete').mockRejectedValueOnce(new Error('실패'));
    await click(button('삭제', screen.getByRole('dialog', { name: '사진을 삭제할까요?' })));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('삭제하지 못했어요. 다시 시도하세요'),
    );
    expect(tiles()).toHaveLength(3);
  });

  it('원본이 없거나 읽지 못하면 크게 보기에서 알리고, 다른 사진으로 넘길 수 있다', async () => {
    await seed();
    await open();
    await click(tile(1));
    const media = mediaOf(getStorage());
    vi.spyOn(media, 'get').mockResolvedValueOnce(undefined);
    await click(button('크게 보기', screen.getByRole('dialog')));
    await waitFor(() => expect(screen.getByText('사진을 읽지 못했어요')).toBeTruthy());
    vi.spyOn(media, 'get').mockRejectedValueOnce(new Error('실패'));
    await click(button('다음 사진'));
    await waitFor(() => expect(screen.getByText('사진을 읽지 못했어요')).toBeTruthy());
    await click(button('다음 사진'));
    await waitFor(() => expect(screen.queryByText('사진을 읽지 못했어요')).toBeNull());
    expect(document.querySelector('.screens-lightbox img')).toBeTruthy();
  });
});

describe('목록', () => {
  it('정렬·검색·태그(모두 가진 것만)로 거르고 [필터 지우기]로 되돌린다', async () => {
    await seed();
    await open();
    await waitFor(() => expect(tiles()[1]).toBe('둘째'));
    expect(tiles()).toEqual([expect.stringMatching(/2026/), '둘째', '첫째']);
    expect(screen.getByText('3장')).toBeTruthy();

    await click(screen.getByText('오래된'));
    expect(tiles()[0]).toBe('첫째');

    const group = screen.getByRole('group', { name: '태그' });
    await click(button(/인자/, group));
    expect(tiles()).toEqual(['첫째', '둘째']);
    await click(button(/비교/, group));
    expect(tiles()).toEqual(['첫째']);
    await click(button(/비교/, group));
    expect(tiles()).toEqual(['첫째', '둘째']);

    await step(() =>
      fireEvent.input(screen.getByRole('searchbox'), { target: { value: '없는 것' } }),
    );
    expect(screen.getByText('조건에 맞는 사진이 없어요')).toBeTruthy();
    await click(button('필터 지우기'));
    expect(tiles()).toHaveLength(3);
  });
});

describe('상세', () => {
  it('이름·메모·태그를 고치면 저장한다', async () => {
    await seed();
    await open();
    await click(tile(2));
    const drawer = screen.getByRole('dialog');
    expect(within(drawer).getByText('540×1170')).toBeTruthy();
    expect(within(drawer).getByText('2KB')).toBeTruthy();

    await blurWith(within(drawer).getByLabelText('이름'), ' 새 이름 ');
    await blurWith(within(drawer).getByLabelText('메모'), '새 메모');
    const tag = within(drawer).getByLabelText('태그');
    await step(() => {
      fireEvent.input(tag, { target: { value: '#하나, 비교, 둘' } });
      fireEvent.keyDown(tag, { key: 'Enter' });
    });
    await waitFor(async () =>
      expect(await items().get('s1')).toMatchObject({
        name: '새 이름',
        memo: '새 메모',
        tags: ['인자', '비교', '하나', '둘'],
      }),
    );
    await click(within(drawer).getByTitle('비교 태그 빼기'));
    await waitFor(async () =>
      expect((await items().get('s1'))!.tags).toEqual(['인자', '하나', '둘']),
    );
  });

  it('크게 보기에서 화살표와 버튼으로 돌아가며 넘기고, 상세도 따라간다', async () => {
    await seed();
    await open();
    await click(tile(1));
    await click(button('크게 보기', screen.getByRole('dialog')));
    expect(screen.getByText('2 / 3')).toBeTruthy();
    await step(() => fireEvent.keyDown(window, { key: 'ArrowRight' }));
    expect(screen.getByText('3 / 3')).toBeTruthy();
    await click(button('다음 사진'));
    expect(screen.getByText('1 / 3')).toBeTruthy();
    await step(() => fireEvent.keyDown(window, { key: 'ArrowLeft' }));
    expect(screen.getByText('3 / 3')).toBeTruthy();
    await click(button('이전 사진'));
    expect(screen.getAllByRole('dialog', { name: /둘째/ })).toHaveLength(2);
  });

  it('크게 보는 중에 새 사진이 들어와도 보던 사진이 그대로다', async () => {
    await seed();
    await open();
    await click(tile(1));
    await click(button('크게 보기', screen.getByRole('dialog')));
    expect(screen.getAllByRole('dialog', { name: /둘째/ })).toHaveLength(2);
    const first = (await items().get('s1'))!;
    await step(() =>
      items().put('s9', { ...first, name: '새것', createdAt: '2026-02-01T00:00:00.000Z' }),
    );
    await waitFor(() => expect(screen.getByText('3 / 4')).toBeTruthy());
    expect(screen.getAllByRole('dialog', { name: /둘째/ })).toHaveLength(2);
  });

  it('걸러져 목록에 없는 사진은 크게 보지 않고, 필터를 지워도 저절로 열리지 않는다', async () => {
    await seed();
    await open();
    await click(tile(1));
    const search = (value: string) =>
      step(() => fireEvent.input(screen.getByRole('searchbox'), { target: { value } }));
    await search('첫째');
    await click(button('크게 보기', screen.getByRole('dialog')));
    await search('');
    expect(tiles()).toHaveLength(3);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('이름을 고쳐 목록에서 빠진 사진은 크게 보기를 닫고, 나중에 저절로 열리지 않는다', async () => {
    await seed();
    await open();
    await click(tile(1));
    const drawer = screen.getByRole('dialog');
    const search = (value: string) =>
      step(() => fireEvent.input(screen.getByRole('searchbox'), { target: { value } }));
    await search('둘째');
    await step(() => {
      const name = within(drawer).getByLabelText('이름');
      name.focus();
      fireEvent.input(name, { target: { value: '바뀐 이름' } });
      name.blur();
      fireEvent.click(button('크게 보기', drawer));
    });
    await waitFor(() => expect(tiles()).toHaveLength(0));
    await search('');
    expect(tiles()).toHaveLength(3);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('태그를 잇따라 빼도 앞서 뺀 태그가 되살아나지 않는다', async () => {
    await seed();
    await open();
    await click(tile(2));
    const drawer = screen.getByRole('dialog');
    const [a, b] = ['인자 태그 빼기', '비교 태그 빼기'].map((t) => within(drawer).getByTitle(t));
    await step(() => {
      fireEvent.click(a!);
      fireEvent.click(b!);
    });
    await waitFor(async () => expect((await items().get('s1'))!.tags).toEqual([]));
  });

  it('상세에서 삭제하면 확인을 받고, 상세를 닫는다', async () => {
    await seed();
    await open();
    await click(tile(1));
    await click(button('삭제', screen.getByRole('dialog')));
    const confirm = screen.getByRole('dialog', { name: '사진을 삭제할까요?' });
    await click(button('취소', confirm));
    expect(await values()).toHaveLength(3);
    await click(button('삭제', screen.getByRole('dialog')));
    await click(button('삭제', screen.getByRole('dialog', { name: '사진을 삭제할까요?' })));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('1장 삭제됨'));
    expect(tiles()).toHaveLength(2);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('선택', () => {
  it('고른 사진을 목록 순서로 보내고 선택을 끝낸다', async () => {
    const sent: unknown[] = [];
    const off = intents.register('test', {
      'imports.openWithImages': (p) => void sent.push(p),
      'receipts.openWithImages': (p) => {
        sent.push(p);
        return new Promise<never>(() => {}); // 영수증은 끝날 때까지 답이 없다
      },
    });
    await seed();
    await open();
    const ids = entries.value.map((e) => e.value.mediaId);
    await click(button('선택'));
    expect(button('보유 등록')).toHaveProperty('disabled', true);
    expect(button('인자 등록')).toHaveProperty('title', '아직 쓸 수 없는 기능이에요');

    await click(tile(2));
    await click(tile(0));
    await click(tile(1));
    await click(tile(1)); // 다시 누르면 뺀다
    expect(screen.getByText('2장 선택')).toBeTruthy();
    await click(button('보유 등록'));
    expect(sent).toEqual([{ images: [ids[2], ids[0]] }]);
    expect(toast.success).toHaveBeenCalledWith('보냄');
    await waitFor(() => expect(screen.queryByText('2장 선택')).toBeNull());

    await click(button('선택'));
    await click(button('모두 선택'));
    await click(button('영수증'));
    expect(sent[1]).toEqual({ images: [ids[2], ids[1], ids[0]], returnTo: '/screens' });
    expect(toast.success).toHaveBeenCalledWith('영수증으로 보냈습니다');
    await waitFor(() => expect(button('선택')).toBeTruthy());
    off();
  });

  it('보내지 못하면 선택을 그대로 둔다', async () => {
    const off = intents.register('test', {
      'factors.addIndividual': () => {
        throw new Error('실패');
      },
    });
    await seed();
    await open();
    await click(button('선택'));
    await click(button('모두 선택'));
    await click(button('인자 등록'));
    expect(toast.error).toHaveBeenCalledWith('보내지 못했어요. 다시 시도하세요');
    expect(screen.getByText('3장 선택')).toBeTruthy();
    off();
  });

  it('여러 장을 지우고, 걸러져 안 보이는 선택은 빼고 센다', async () => {
    await seed();
    await open();
    await click(button('선택'));
    await click(button('모두 선택'));
    await click(button(/비교/, screen.getByRole('group', { name: '태그' })));
    expect(screen.getByText('1장 선택')).toBeTruthy();
    await click(button(/비교/, screen.getByRole('group', { name: '태그' })));
    await click(button('삭제'));
    await click(button('삭제', screen.getByRole('dialog', { name: '3장을 삭제할까요?' })));
    await waitFor(() => expect(screen.getByText('보관한 사진이 없어요')).toBeTruthy());
    expect(await mediaOf(getStorage()).list()).toHaveLength(0);
  });
});

describe('스크린샷 폴더', () => {
  it('데스크톱에서만 메뉴가 있고, 폴더를 정해야 켤 수 있다', async () => {
    await open();
    expect(screen.queryByTestId('screens-folder-menu')).toBeNull();
    cleanup();

    desktop = true;
    folders.get.mockResolvedValue({ screenshots: null });
    folders.choose.mockResolvedValue({ screenshots: '/shots' });
    folders.open.mockRejectedValue(new Error('없음'));
    await open();
    await click(screen.getByTestId('screens-folder-menu'));
    expect(screen.queryByRole('button', { name: '열기' })).toBeNull();
    await click(screen.getByRole('switch'));
    expect(toast.error).toHaveBeenCalledWith('폴더를 먼저 지정하세요');

    await click(button('폴더 지정'));
    expect(folders.choose).toHaveBeenCalledWith('screenshots');
    expect(screen.getByDisplayValue('/shots')).toBeTruthy();
    expect(button('바꾸기')).toBeTruthy();
    await click(screen.getByRole('switch'));
    await waitFor(async () =>
      expect((await getStorage().single(folderImportStore).get()).enabled).toBe(true),
    );
    await click(button('열기'));
    expect(toast.error).toHaveBeenCalledWith('폴더를 열지 못했어요');

    vi.spyOn(backend, 'put').mockRejectedValueOnce(new Error('실패'));
    await click(screen.getByRole('switch'));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('설정을 저장하지 못했어요. 다시 시도하세요'),
    );
    expect(screen.getByRole('switch')).toHaveProperty('ariaChecked', 'true');
  });
});
