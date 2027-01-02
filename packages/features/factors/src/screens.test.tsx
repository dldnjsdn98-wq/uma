// @vitest-environment jsdom
/** 편집기·목록 화면의 동작(저장소·media는 메모리, 이미지 디코딩·인식은 가짜) */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { buildFactorCatalog } from '@uma/domain/factors';
import { toIndividualSource } from '@uma/domain/lineage-search';
import { getPlatform, initRuntime, intents, startFeatures } from '@uma/runtime';
import type * as Actions from './actions.ts';
import type * as StorageModule from '@uma/storage';
import type { ImageCodec, MediaStore, Storage } from '@uma/storage';
import type { RgbaImage } from '@uma/vision';
import type { RecognizeOptions, RecognizeResult } from './recognize/recognize.ts';

// jsdom의 Blob은 structuredClone(메모리 저장소)을 지나면 Blob이 아니게 된다: Node 것을 쓴다
await vi.hoisted(async () => {
  const { Blob, File } = await import('node:buffer');
  Object.assign(globalThis, { Blob, File });
});
const recognizer = vi.hoisted(() => ({
  run: null as null | ((imgs: unknown[], o: unknown) => Promise<unknown>),
}));
const crops = vi.hoisted(() => ({ used: [] as unknown[] }));
/** 저장이 끝나는 때를 테스트가 정한다(기본은 바로) */
const saving = vi.hoisted(() => ({ gate: null as null | Promise<void> }));

vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    activeGoalProfile: signal(null),
    goalProfileStatus: signal('none'),
    activeGoalAdjustments: signal(null),
    goalList: signal([]),
  };
});
vi.mock('./data.ts', () => ({
  loadCatalog: async () =>
    buildFactorCatalog({ skills: [], details: [], catalog: { items: [], raceNames: [] } }),
  loadGuides: async () => [],
  // 출처와 겹침(FAC-12)의 카드 데이터는 origin/origin.test.tsx에서 본다
  data: () => {
    const none = () => new Promise(() => undefined);
    return { catalog: none, load: none };
  },
}));
vi.mock('./actions.ts', async (orig) => {
  const real = await orig<typeof Actions>();
  return {
    ...real,
    saveIndividual: async (...a: Parameters<typeof real.saveIndividual>) => {
      const r = await real.saveIndividual(...a);
      await saving.gate;
      return r;
    },
    saveDraft: async (...a: Parameters<typeof real.saveDraft>) => {
      await real.saveDraft(...a);
      await saving.gate;
    },
  };
});
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => ({}) }));
vi.mock('./recognize/worker-client.ts', () => ({ pixelsWorker: () => ({}) }));
vi.mock('./recognize/recognize.ts', async (orig) => ({
  ...(await orig<object>()),
  recognizeFactorImages: (imgs: unknown[], o: unknown) => recognizer.run!(imgs, o),
}));
vi.mock('./image-io.ts', async (orig) => ({
  ...(await orig<object>()),
  autoCrop: () => ({ top: 40, bottom: 20, left: 10, right: 5 }),
  cropForRecognize: (_b: unknown, crop: unknown): RgbaImage => {
    crops.used.push(crop);
    return { width: 1, height: 1, data: new Uint8ClampedArray(4) };
  },
}));

// 기본 해석기는 브라우저 캔버스가 있어야 한다: 크기만 돌려주는 해석기로 바꾼다
vi.mock('@uma/storage', async (orig) => {
  const real = await orig<typeof StorageModule>();
  let store: MediaStore | null = null;
  const codec: ImageCodec = {
    analyze: async () => ({ width: 1080, height: 2340, thumb: new Blob(['t']) }),
  };
  return {
    ...real,
    mediaOf: (s: Storage) => (store ??= real.createMediaStore(s, { codec })),
  };
});

const { createMemoryBackend, createStorage } = await import('@uma/storage');
const { default: factors } = await import('./index.ts');
const { default: FactorsPage } = await import('./FactorsPage.tsx');
const { newIndividual, removeIndividual, saveIndividual, setInheritOnly, undoAddIndividual } =
  await import('./actions.ts');
const { readIndividual } = await import('./inherit-only.ts');
const { draftStore, individualsStore, inheritOnlyStore, prefsStore, raisingsStore } =
  await import('./store.ts');
const { deps, ensureCatalog, individuals, pastedImages } = await import('./state.ts');
const { toast } = await import('@uma/ui');

const NOTHING: RecognizeResult = { rows: [], raw: [], skipped: 0, unsure: [] };
const png = (name: string) => new File([name], `${name}.png`, { type: 'image/png' });
const path = () => location.hash.replace(/^#/, '');
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const photos = () => screen.queryAllByRole('button', { name: '빼기' }).length;

function paste(...files: File[]) {
  const e = new Event('paste', { bubbles: true, cancelable: true });
  Object.assign(e, {
    clipboardData: {
      items: files.map((f) => ({ kind: 'file', type: f.type, getAsFile: () => f })),
    },
  });
  window.dispatchEvent(e);
}

/** act 밖에서 그린 화면의 effect는 다음 프레임(늦어도 35ms) 뒤에 돈다 */
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 60)));

const open = async (subpath: string, query = '') => {
  const view = render(
    <FactorsPage subpath={subpath} query={new URLSearchParams(query)} {...({} as object)} />,
  );
  if (subpath) await screen.findByRole('textbox', { name: '개체 이름' });
  else await screen.findByRole('heading', { name: '인자 평가' });
  await settle(); // 붙여넣기 듣기 같은 effect까지 끝낸다
  return view;
};
const addText = async (text: string) => {
  if (!screen.queryByRole('textbox', { name: '텍스트로 추가' })) await click('텍스트로 추가');
  fireEvent.input(screen.getByRole('textbox', { name: '텍스트로 추가' }), {
    target: { value: text },
  });
  await click('추가');
};
const seed = (name: string, init: object = {}) =>
  saveIndividual(deps(), newIndividual(deps(), { name, ...init }));
const entry = (id: string, name: string, stars: 1 | 2 | 3 | null, reviewed = true) => ({
  id,
  name,
  stars,
  reviewed,
  sources: ['직접 입력'],
  origin: 'manual' as const,
});

const backend = createMemoryBackend();
/** 같은 저장소를 쓰는 다른 탭. 이 탭에는 알림이 오지 않는다 */
const otherTab = async () => {
  const tab = createStorage(backend);
  await tab.register([individualsStore, inheritOnlyStore, draftStore, raisingsStore, prefsStore]);
  return {
    ...deps(),
    individuals: tab.keyed(individualsStore),
    marks: tab.keyed(inheritOnlyStore),
    draft: tab.single(draftStore),
    raisings: tab.keyed(raisingsStore),
    prefs: tab.single(prefsStore),
  };
};

beforeAll(async () => {
  // jsdom에 없는 것: 이미지 디코딩, 대화상자 열기, object URL
  vi.stubGlobal('createImageBitmap', async (b: Blob) => {
    if ((await b.text()).startsWith('bad')) throw new Error('decode');
    return { width: 1080, height: 2340, close() {} };
  });
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  initRuntime({
    storage: createStorage(backend),
    platform: { kind: 'web', info: { appVersion: '0' }, files: {} },
  } as never);
  await startFeatures([factors]);
  await ensureCatalog();
});
beforeEach(async () => {
  // 사진을 넣으면 바로 읽는다. 따로 정하지 않은 시험에서는 아무것도 못 읽은 것으로 둔다
  recognizer.run = async () => NOTHING;
  saving.gate = null;
  crops.used = [];
  for (const { value } of await deps().individuals.list())
    await deps().individuals.delete(value.id);
  await deps().draft.set({ individual: null });
  await deps().media.releaseOwners('factors:');
  await waitFor(() => expect(individuals.value).toHaveLength(0));
  location.hash = '';
});
afterEach(cleanup);

describe('편집기: 저장·임시 저장·삭제', () => {
  it('텍스트로 넣고 이름을 바꿔 저장하면 개체가 남고 그 개체 주소로 간다', async () => {
    await open('new');
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    await addText('스피드 3\n중거리 2');
    expect(screen.getByRole('button', { name: /스피드/ })).toBeTruthy();
    fireEvent.input(screen.getByRole('textbox', { name: '개체 이름' }), {
      target: { value: '키타산' },
    });
    await click('모두 확인');
    await act(async () => void fireEvent.click(screen.getByRole('checkbox')));
    await click('저장');
    await waitFor(() => expect(path()).toMatch(/^\/factors\/f/));
    const [saved] = await deps().individuals.list();
    expect(path()).toBe(`/factors/${saved!.value.id}`);
    expect(saved!.value).toMatchObject({
      name: '키타산',
      complete: true,
      factors: [
        { name: '스피드', stars: 3, reviewed: true },
        { name: '중거리', stars: 2, reviewed: true },
      ],
    });
  });

  it('임시 저장한 값을 이어서 열고, 저장하면 임시 입력을 비운다', async () => {
    const first = await open('new');
    await addText('파워 1');
    await click('임시 저장');
    await waitFor(async () => expect((await deps().draft.get()).individual).not.toBeNull());
    first.unmount();
    await open('draft');
    expect(screen.getByRole('button', { name: /파워/ })).toBeTruthy();
    await click('저장');
    await waitFor(async () => expect((await deps().draft.get()).individual).toBeNull());
    expect(await deps().individuals.list()).toHaveLength(1);
  });

  it('고친 뒤 목록으로 갈 때만 묻고, 거절하면 남는다', async () => {
    const ind = await seed('가');
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    await open(ind.id);
    await addText('파워 1');
    await click('목록');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(path()).toBe('');
    ask.mockReturnValue(true);
    await click('목록');
    expect(path()).toBe('/factors');
  });

  it('삭제를 확인하면 개체를 지우고 목록으로 간다', async () => {
    const ind = await seed('가');
    await open(ind.id);
    await click('삭제');
    expect(screen.getByText("'가' 개체와 사진을 삭제할까요?")).toBeTruthy();
    const all = screen.getAllByRole('button', { name: '삭제' });
    await act(async () => void fireEvent.click(all.at(-1)!));
    await waitFor(() => expect(path()).toBe('/factors'));
    expect(await deps().individuals.list()).toHaveLength(0);
  });

  it('계승 전용을 켜고 저장하면 남고, 전체 목록 확인과 인자는 그대로다(B12)', async () => {
    const ind = await seed('가', { complete: true, factors: [entry('r1', '스피드', 3)] });
    await open(ind.id);
    const box = () => screen.getByRole('switch', { name: '계승 전용' });
    const title = screen.getByRole('heading', { level: 1 }).textContent;
    expect(box().getAttribute('aria-checked')).toBe('false');
    await act(async () => void fireEvent.click(box()));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title);
    await click('저장');
    await settle();
    expect(individuals.value).toEqual([{ ...ind, inheritOnly: true }]);
    cleanup();
    await open(ind.id);
    expect(box().getAttribute('aria-checked')).toBe('true');
  });

  describe('계승 전용만 바꿔 저장(B12)', () => {
    /** 표시를 뺀 개체와, 가계도가 탐색에 보내는 값 */
    const contentOf = async (id: string) => {
      await settle();
      const { inheritOnly, ...rest } = individuals.value.find((i) => i.id === id)!;
      return {
        inheritOnly: !!inheritOnly,
        rest,
        source: toIndividualSource(rest, await ensureCatalog()),
      };
    };
    /** 이름이 같은 줄 둘(저장 전 정리를 거치면 하나로 합쳐지고 별을 모르게 된다)을 가진 부모 */
    const addParent = async () => {
      const { individualId: id } = await intents.send('factors.addIndividual', {
        source: 'capture',
        name: '부모',
        cardId: '100101',
        factors: [
          { name: '마일', stars: 1 },
          { name: '마일', stars: 3 },
        ],
      });
      const kid = await seed('자식', { cardId: '100201' });
      await intents.send('factors.linkRaising', {
        individualId: kid.id,
        raising: {
          ...{ scenario: null, trainee: '100201', supports: [null, null, null, null, null, null] },
          ...{ parents: [id, null], hintSkillIds: [], source: 'manual' },
        },
      } as never);
      return id;
    };
    const toggle = () =>
      act(async () => void fireEvent.click(screen.getByRole('switch', { name: '계승 전용' })));

    it('같은 이름의 줄을 합치지 않고, 고친 날과 가계도에 보내는 값이 그대로다', async () => {
      const id = await addParent();
      const before = await contentOf(id);
      expect(before.rest.factors.map((f) => f.stars)).toEqual([1, 3]);
      await open(id);
      for (const inheritOnly of [true, false]) {
        await toggle();
        await click('저장');
        expect(await contentOf(id)).toEqual({ ...before, inheritOnly });
      }
      // 켰다가 도로 끄고 저장해도 내용을 건드리지 않는다
      await toggle();
      await toggle();
      await click('저장');
      expect(await contentOf(id)).toEqual(before);
      // 다른 것도 고쳤으면 전처럼 정리해서 저장한다
      fireEvent.input(screen.getByRole('textbox', { name: '개체 이름' }), {
        target: { value: '고친 이름' },
      });
      await toggle();
      await click('저장');
      const after = await contentOf(id);
      expect(after).toMatchObject({ inheritOnly: true, rest: { name: '고친 이름' } });
      expect(after.rest.factors).toHaveLength(1);
      expect(after.rest.updatedAt > before.rest.updatedAt).toBe(true);
    });

    it('임시 입력을 이어서 열어 표시만 바꿔도 같다', async () => {
      const id = await addParent();
      const before = await contentOf(id);
      await open(id);
      await click('임시 저장');
      await settle();
      cleanup();
      await open('draft');
      await toggle();
      await click('저장');
      expect(await contentOf(id)).toEqual({ ...before, inheritOnly: true });
      expect((await deps().draft.get()).individual).toBeNull();
    });

    const rename = (value: string) =>
      fireEvent.input(screen.getByRole('textbox', { name: '개체 이름' }), { target: { value } });

    it('이어서 한 번 더 저장해도, 아무것도 고치지 않고 저장해도 개체를 건드리지 않는다', async () => {
      const id = await addParent();
      const before = await contentOf(id);
      await open(id);
      await toggle();
      await click('저장');
      await click('저장');
      expect(await contentOf(id)).toEqual({ ...before, inheritOnly: true });
      // 기다리지 않고 두 번 눌러도 같다
      await toggle();
      await act(async () => {
        fireEvent.click(button('저장'));
        fireEvent.click(button('저장'));
      });
      expect(await contentOf(id)).toEqual(before);
      // 연 뒤로 아무것도 누르지 않았어도 같다
      cleanup();
      await open(id);
      await click('저장');
      expect(await contentOf(id)).toEqual(before);
    });

    it('고치지 않고 저장만 해도 사용자가 저장한 것이라, 어느 탭에서도 되돌리기로 지우지 않는다', async () => {
      const { individualId: id } = await intents.send('factors.addIndividual', {
        source: 'capture',
        name: '가',
      });
      await open(id);
      await click('저장');
      await settle();
      expect(await undoAddIndividual(deps(), id)).toBe(false);
      expect(await deps().marks.get(id)).toEqual({ on: false });
    });

    it.each(['편집기', '임시 입력'])(
      '다른 탭에서 지운 개체는 표시를 저장해도 되살리지 않고 알린다(%s)',
      async (from) => {
        const error = vi.spyOn(toast, 'error');
        const id = await addParent();
        await open(id);
        if (from === '임시 입력') {
          await click('임시 저장');
          await settle();
          cleanup();
          await open('draft');
        }
        await removeIndividual(await otherTab(), id);
        await toggle();
        await click('저장');
        await settle();
        expect(await deps().individuals.get(id)).toBeUndefined();
        expect(error).toHaveBeenCalledWith('이미 지운 개체라 저장하지 않았어요');
        // 도로 끄고 저장해도 같다
        await toggle();
        await click('저장');
        await settle();
        expect(await deps().individuals.get(id)).toBeUndefined();
        expect(await deps().marks.get(id)).toBeUndefined();
        expect(error).toHaveBeenCalledTimes(2);
        error.mockRestore();
      },
    );

    it('표시를 건드리지 않고 다른 것만 고쳐 저장하면, 그 사이 다른 탭에서 켠 표시가 남는다', async () => {
      const { id } = await seed('가');
      await open(id);
      await setInheritOnly(await otherTab(), id, true);
      rename('고친 이름');
      await click('저장');
      await settle();
      expect(await readIndividual(deps(), id)).toMatchObject({
        name: '고친 이름',
        inheritOnly: true,
      });
      // 저장한 뒤에는 화면도 맞고, 직접 끄면 꺼진다
      expect(screen.getByRole('switch', { name: '계승 전용' }).getAttribute('aria-checked')).toBe(
        'true',
      );
      rename('또 고침');
      await toggle();
      await click('저장');
      await settle();
      expect((await readIndividual(deps(), id))!.inheritOnly).toBeUndefined();
    });

    it('임시 저장을 거쳐도 건드리지 않은 표시는 다른 탭에서 켠 것을 따르고, 건드린 표시는 남는다', async () => {
      const { id } = await seed('가');
      await open(id);
      await setInheritOnly(await otherTab(), id, true);
      rename('고친 이름');
      await click('임시 저장');
      await settle();
      cleanup();
      await open('draft');
      await click('저장');
      await settle();
      expect(await readIndividual(deps(), id)).toMatchObject({
        name: '고친 이름',
        inheritOnly: true,
      });
      cleanup();
      await open(id);
      await toggle();
      await click('임시 저장');
      await settle();
      expect((await readIndividual(deps(), id))!.inheritOnly).toBe(true);
      cleanup();
      await open('draft');
      await click('저장');
      await settle();
      expect((await readIndividual(deps(), id))!.inheritOnly).toBeUndefined();
    });
  });

  it('없는 개체는 안내를 보인다', async () => {
    render(<FactorsPage subpath="none" query={new URLSearchParams()} {...({} as object)} />);
    expect(await screen.findByText('개체를 찾을 수 없어요')).toBeTruthy();
  });
});

describe('목록에서 화면 가져오기로', () => {
  it('화면을 읽을 수 있는 곳에서만 [화면에서 읽기]를 둔다', async () => {
    await open('');
    expect(screen.queryByRole('button', { name: '화면에서 읽기' })).toBeNull();
    cleanup();
    const platform = getPlatform() as unknown as { capture?: object };
    platform.capture = {};
    try {
      await open('');
      await click('화면에서 읽기');
      expect(path()).toBe('/import/live');
    } finally {
      delete platform.capture;
    }
  });
});

describe('편집기: 모두 맞아요, 저장', () => {
  it('한 번 눌러 모든 줄과 전체 목록을 확인하고 저장한다. 다 확인한 뒤에는 단추가 없다', async () => {
    await open('new');
    expect(screen.queryByRole('button', { name: '모두 맞아요, 저장' })).toBeNull();
    await addText('스피드 3\n중거리 2');
    await click('모두 맞아요, 저장');
    await waitFor(() => expect(path()).toMatch(/^\/factors\/f/));
    const [saved] = await deps().individuals.list();
    expect(saved!.value).toMatchObject({
      complete: true,
      factors: [{ reviewed: true }, { reviewed: true }],
    });
    cleanup();
    await open(saved!.id);
    expect(screen.queryByRole('button', { name: '모두 맞아요, 저장' })).toBeNull();
  });

  it('다 확인하고 저장한 개체를 다시 열면 확인할 인자가 있다고 하지 않는다(D505)', async () => {
    await open('new');
    await addText('스피드 3\n중거리 2');
    expect(screen.getByText('확인할 인자가 2종 있어요')).toBeTruthy();
    await click('모두 맞아요, 저장');
    await waitFor(() => expect(path()).toMatch(/^\/factors\/f/));
    const [saved] = await deps().individuals.list();
    cleanup();
    await open(saved!.id);
    expect(screen.getByRole('checkbox', { name: '전체 목록 확인' })).toHaveProperty(
      'checked',
      true,
    );
    expect(screen.queryByText(/확인할 인자가/)).toBeNull();
    // 목표가 없어 거리 인자가 맞는지는 아직 모른다
    expect(screen.getByText('유효한지 미리 알 수 없는 인자가 1종 있어요')).toBeTruthy();
  });

  describe('목표가 있을 때의 제목(D505)', () => {
    const title = () => screen.getByRole('heading', { level: 1 }).textContent;
    const setGoal = async (profile: object | null) => {
      const goal = (await import('@uma/feature-goal/selectors')) as unknown as Record<
        'activeGoalProfile' | 'goalProfileStatus',
        { value: unknown }
      >;
      goal.activeGoalProfile.value = profile;
      goal.goalProfileStatus.value = profile ? 'ready' : 'none';
    };
    beforeEach(() =>
      setGoal({
        goal: { id: 'g', name: '', pace: '1', runnerCardId: null, target: { kind: 'custom' } },
        race: {
          ...{ ground: 1, distance: 1600, trackId: null, banned: [] },
          ...{ competitionId: 'c', status: 'estimated' },
        },
        course: { distanceType: 'mile', trackName: null },
        skills: [],
        index: {},
        balance: [],
        statProfile: { weights: { speed: 1, stamina: 0, power: 0, guts: 0, wit: 0 } },
      }),
    );
    afterEach(() => setGoal(null));

    it('다 확인했으면 대회 조건이 예상이어도 할 일이 남았다고 하지 않는다', async () => {
      const ind = await seed('가', { factors: [entry('r1', '스피드', 2, false)] });
      await open(ind.id);
      expect(title()).toMatch(/^목표 점수는 \d+점,\s*확인할 것이 남았어요$/);
      await click('모두 맞아요, 저장');
      await settle();
      cleanup();
      await open(ind.id);
      expect(title()).toMatch(/^목표 점수는 \d+점,\s*판정은 달라질 수 있어요$/);
      expect(screen.getByText('대회 조건이 아직 예상이에요')).toBeTruthy();
    });

    it('빈 줄이 남아 [확인할 인자]가 떠 있으면 제목도 확인할 것이 남았다고 한다', async () => {
      await open('new');
      await click('인자 추가');
      await click('닫기');
      await act(
        async () => void fireEvent.click(screen.getByRole('checkbox', { name: '전체 목록 확인' })),
      );
      expect(screen.getByRole('checkbox', { name: '전체 목록 확인' })).toHaveProperty(
        'checked',
        true,
      );
      expect(button('확인할 인자 1개')).toBeTruthy();
      expect(title()).toMatch(/확인할 것이 남았어요$/);
    });
  });

  it('별을 모르거나 엇갈린 줄이 있으면 저장하지 않고 그 줄을 연다', async () => {
    const ind = await seed('가', {
      factors: [
        entry('r1', '스피드', 2, false),
        // 다른 기능에서 온 줄은 합쳐지지 않은 채로 있을 수 있다
        entry('r2', '파워', 2, false),
        entry('r3', '파워', 3, false),
        entry('r4', '근성', null, false),
      ],
    });
    await open(ind.id);
    await click('확인할 인자 2개');
    expect((screen.getByLabelText('이름') as HTMLInputElement).value).toBe('파워');
    const star = (value: string) =>
      act(
        async () =>
          void fireEvent.change(screen.getByRole('combobox', { name: '별' }), {
            target: { value },
          }),
      );
    await star('3');
    await click('적용');
    await click('확인할 인자 1개');
    expect((screen.getByLabelText('이름') as HTMLInputElement).value).toBe('근성');
    await star('1');
    await click('적용');
    expect((await deps().individuals.get(ind.id))!.complete).toBe(false);
    await click('모두 맞아요, 저장');
    await settle();
    expect(await deps().individuals.get(ind.id)).toMatchObject({
      complete: true,
      factors: [
        { name: '스피드', stars: 2, reviewed: true },
        { name: '파워', stars: 3, reviewed: true },
        { name: '근성', stars: 1, reviewed: true },
      ],
    });
  });

  describe('열려 있는 개체와 버블의 되돌리기(D479)', () => {
    const add = async () =>
      (
        await intents.send('factors.addIndividual', {
          source: 'capture',
          factors: [{ name: '스피드', stars: 3 }],
        })
      ).individualId;
    const undo = (individualId: string) =>
      intents.send('factors.undoAddIndividual', { individualId });
    const replace = (individualId: string) =>
      intents.send('factors.replaceAddedIndividual', {
        individualId,
        source: 'capture',
        factors: [
          { name: '스피드', stars: 3 },
          { name: '파워', stars: 2 },
        ],
      });

    it('열어 보기만 했으면 지우고, 열린 화면은 없는 개체라고 알린다', async () => {
      const id = await add();
      await open(id);
      await act(async () => expect(await undo(id)).toEqual({ removed: true }));
      expect(await screen.findByText('개체를 찾을 수 없어요')).toBeTruthy();
      expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
      expect(await deps().individuals.get(id)).toBeUndefined();
    });

    it('열어 보기만 했으면 바꾸고, 열린 화면도 바뀐 내용이라 [저장]이 옛 내용으로 덮지 않는다', async () => {
      const id = await add();
      await open(id);
      await act(async () => expect(await replace(id)).toEqual({ status: 'replaced' }));
      expect(await screen.findByRole('button', { name: /^파워/ })).toBeTruthy();
      await settle();
      await click('저장');
      await settle();
      expect((await deps().individuals.get(id))!.factors.map((f) => f.name)).toEqual([
        '스피드',
        '파워',
      ]);
    });

    it('고치는 중이면 지우지도 바꾸지도 않는다. 인자 창을 열어 둔 것도 고치는 중이다', async () => {
      const id = await add();
      const view = await open(id);
      await click(/^스피드/);
      expect(await undo(id)).toEqual({ removed: false });
      await click('닫기');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.input(screen.getByRole('textbox', { name: '개체 이름' }), {
        target: { value: '고친 이름' },
      });
      await settle();
      expect(await undo(id)).toEqual({ removed: false });
      expect(await replace(id)).toEqual({ status: 'kept' });
      expect(screen.getByRole('textbox', { name: '개체 이름' })).toHaveProperty(
        'value',
        '고친 이름',
      );
      view.unmount();
      expect(await undo(id)).toEqual({ removed: true });
    });
  });

  it('[저장]은 확인하지 않은 줄을 확인으로 바꾸지 않는다', async () => {
    const ind = await seed('가', {
      factors: [entry('r1', '스피드', 2, true), entry('r2', '파워', 2, false)],
    });
    await open(ind.id);
    await click('저장');
    await settle();
    expect(await deps().individuals.get(ind.id)).toMatchObject({
      complete: false,
      factors: [{ reviewed: true }, { reviewed: false }],
    });
  });
});

describe('편집기: 사진·인식', () => {
  it('연달아 붙여넣어도 사진이 모두 들어가고, 첫 사진에서만 자동으로 자른다', async () => {
    await open('new');
    const ok = vi.spyOn(toast, 'success');
    await act(async () => {
      paste(png('a'));
      paste(png('b'));
    });
    await waitFor(() => expect(photos()).toBe(2));
    const cropped = ok.mock.calls.filter((c) => c[0] === '원본 화면 영역을 자동으로 맞췄어요');
    expect(cropped).toHaveLength(1);
    await waitFor(() => expect(button('임시 저장')).toHaveProperty('disabled', false));
    await click('임시 저장');
    await waitFor(async () =>
      expect((await deps().draft.get()).individual).toMatchObject({
        images: [expect.any(String), expect.any(String)],
        imageSettings: { crop: { top: 40, bottom: 20, left: 10, right: 5 } },
      }),
    );
  });

  it('읽지 못한 사진은 빼고 나머지를 넣고, 저장하지 않고 떠나면 사진을 지운다', async () => {
    const view = await open('new');
    const err = vi.spyOn(toast, 'error');
    await act(async () => paste(png('bad'), png('a')));
    await waitFor(() => expect(photos()).toBe(1));
    expect(err).toHaveBeenCalledWith('이미지 파일만 넣을 수 있어요');
    expect(await deps().media.list()).toHaveLength(1);
    view.unmount();
    await waitFor(async () => expect(await deps().media.list()).toHaveLength(0));
  });

  it('넣자마자 읽고, 읽는 동안 이름을 고칠 수 있으며, 결과를 직접 넣은 행에 더한다', async () => {
    await open('new');
    await addText('파워 1');
    let finish!: (r: RecognizeResult) => void;
    let opts!: RecognizeOptions;
    recognizer.run = (_i, o) => {
      opts = o as RecognizeOptions;
      return new Promise((r) => (finish = r as typeof finish));
    };
    const ok = vi.spyOn(toast, 'success');
    await act(async () => paste(png('a')));
    await waitFor(() => expect(finish).toBeTruthy());
    expect(opts.columns).toBe(2);
    expect(crops.used).toEqual([{ top: 40, bottom: 20, left: 10, right: 5 }]);
    act(() => opts.onProgress!(3, 8));
    expect(screen.getByText('인식 중 3/8')).toBeTruthy();
    expect(button('저장')).toHaveProperty('disabled', true);
    const name = screen.getByRole('textbox', { name: '개체 이름' }) as HTMLInputElement;
    await act(async () => void fireEvent.input(name, { target: { value: '고친 이름' } }));
    await act(async () => {
      const { id: _, ...row } = entry('x', '스피드', 3, false);
      finish({
        rows: [{ ...row, origin: 'ocr', sources: ['사진 1 · 1열'] }],
        raw: [],
        skipped: 0,
        unsure: [],
      });
    });
    await waitFor(() => expect(ok).toHaveBeenCalledWith('후보 1종. 별 수와 이름을 확인해 주세요'));
    expect(photos()).toBe(1);
    expect(name.value).toBe('고친 이름');
    expect(screen.getByRole('button', { name: /파워/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /스피드/ })).toBeTruthy();
    expect(button('다시 인식')).toBeTruthy();
  });

  it('읽는 중에 사진을 더 넣으면 조용히 멈추고 모두 넣은 뒤 처음부터 읽는다', async () => {
    await open('new');
    const show = vi.spyOn(toast, 'show');
    const error = vi.spyOn(toast, 'error');
    const read: number[] = [];
    recognizer.run = (imgs, o) => {
      read.push(imgs.length);
      if (imgs.length > 1) return Promise.resolve(NOTHING);
      return new Promise((_r, no) =>
        (o as RecognizeOptions).signal!.addEventListener('abort', () => no(new Error('x'))),
      );
    };
    await act(async () => paste(png('a')));
    await waitFor(() => expect(read).toEqual([1]));
    await act(async () => {
      paste(png('b'));
      paste(png('c'));
    });
    await waitFor(() => expect(read).toEqual([1, 3]));
    expect(photos()).toBe(3);
    expect(show).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('넣은 사진을 읽는 중에 못 쓰는 사진을 넣어도 앞의 사진은 끝까지 읽는다', async () => {
    await open('new');
    let runs = 0;
    recognizer.run = (_i, o) =>
      ++runs > 1
        ? Promise.resolve(NOTHING)
        : new Promise((_r, no) =>
            (o as RecognizeOptions).signal!.addEventListener('abort', () => no(new Error('x'))),
          );
    await act(async () => paste(png('a')));
    await waitFor(() => expect(runs).toBe(1));
    await act(async () => paste(png('bad')));
    await waitFor(() => expect(runs).toBe(2));
    expect(photos()).toBe(1);
  });

  it('본인 것인지 모르는 사진의 인자는 넣지 않고 묻는다(D167)', async () => {
    await open('new');
    const row = (name: string) => {
      const { id: _, ...r } = entry('x', name, 3, false);
      return { ...r, origin: 'ocr' as const, sources: ['사진 1 · 1열'] };
    };
    recognizer.run = async () => ({
      rows: [row('스피드')],
      raw: [],
      skipped: 0,
      unsure: [
        { image: 1, rows: [row('파워')] },
        { image: 2, rows: [row('근성')] },
      ],
    });
    await act(async () => paste(png('a'), png('b'), png('c')));
    const second = await screen.findByRole('group', { name: '사진 2' });
    // 답하지 않은 사진이 있으면 전부 맞다고 저장하지 않고 그 자리로 데려간다
    await click('확인할 사진 2장');
    expect(document.activeElement).toBe(
      within(second).getByRole('button', { name: '본인 인자로 넣기' }),
    );
    expect(await deps().individuals.list()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /파워/ })).toBeNull();
    fireEvent.click(within(second).getByRole('button', { name: '본인 인자로 넣기' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /파워/ })).toBeTruthy());
    expect(screen.getByRole('button', { name: /스피드/ })).toBeTruthy();
    const third = screen.getByRole('group', { name: '사진 3' });
    fireEvent.click(within(third).getByRole('button', { name: '넣지 않기' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: '사진 3' })).toBeNull());
    expect(screen.queryByRole('button', { name: /근성/ })).toBeNull();
  });

  it('인식을 취소하면 목록을 그대로 두고 안내한다', async () => {
    await open('new');
    const run = vi.fn(
      (_i: unknown, o: unknown) =>
        new Promise((_r, no) =>
          (o as RecognizeOptions).signal!.addEventListener('abort', () => no(new Error('x'))),
        ),
    );
    recognizer.run = run;
    const info = vi.spyOn(toast, 'show');
    await act(async () => paste(png('a')));
    await waitFor(() => expect(run).toHaveBeenCalled());
    await click('취소');
    await waitFor(() => expect(info).toHaveBeenCalledWith('인식을 취소했어요. 목록은 그대로예요'));
    expect(button('인식')).toBeTruthy();
  });

  it('인식하려고 사진을 읽는 중에 편집기를 떠나면 남은 사진을 읽지 않고 조용히 끝낸다(D77)', async () => {
    const view = await open('new');
    await act(async () => paste(png('a'), png('b')));
    await waitFor(() => expect(button('다시 인식')).toHaveProperty('disabled', false));
    const decode = globalThis.createImageBitmap;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = vi.fn(async (b: Blob) => (await gate, decode(b)));
    vi.stubGlobal('createImageBitmap', slow);
    const run = vi.fn();
    recognizer.run = run;
    const show = vi.spyOn(toast, 'show');
    const error = vi.spyOn(toast, 'error');
    await click('다시 인식');
    await waitFor(() => expect(slow).toHaveBeenCalledTimes(1));
    view.unmount();
    release();
    await settle();
    vi.stubGlobal('createImageBitmap', decode);
    expect(slow).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('사진 한 장을 다른 개체로 나눈다', async () => {
    await open('new');
    await act(async () => paste(png('a'), png('b')));
    await waitFor(() => expect(photos()).toBe(2));
    await act(
      async () => void fireEvent.click(screen.getAllByRole('button', { name: '다른 개체로' })[1]!),
    );
    await waitFor(() => expect(photos()).toBe(1));
    const [other] = await deps().individuals.list();
    expect(other!.value).toMatchObject({ name: '새 개체 · 분리 2', images: [expect.any(String)] });
  });

  it('영수증으로 보내고, 돌아온 합성본을 임시 입력에 붙여 자르지 않고 인식한다', async () => {
    const sent: unknown[] = [];
    const back = await deps().media.put(png('composite'), { owner: 'receipts:w' });
    const off = intents.register('receipts', {
      'receipts.openWithImages': async (p: unknown) => {
        sent.push(p);
        return { composite: back.id };
      },
    } as never);
    const first = await open('new');
    await act(async () => paste(png('a')));
    await waitFor(() => expect(photos()).toBe(1));
    await click('영수증으로 합치기');
    await waitFor(() => expect(path()).toBe('/factors/draft'));
    off();
    expect(sent).toEqual([
      { images: [expect.any(String)], returnTo: '/factors/draft', individualName: '새 개체' },
    ]);
    first.unmount();
    await open('draft');
    expect(screen.getByRole('button', { name: '원본으로 인식' })).toBeTruthy();
    crops.used = [];
    await click('인식');
    await waitFor(() => expect(crops.used).toEqual([{ top: 0, bottom: 0, left: 0, right: 0 }]));
  });
});

describe('편집기: 저장이 끝나기 전에 고친 내용', () => {
  /** 저장을 붙잡아 두고, 돌려준 함수로 끝낸다 */
  const holdSaving = () => {
    let release!: () => void;
    saving.gate = new Promise((r) => (release = r));
    return () =>
      act(async () => {
        saving.gate = null;
        release();
        await new Promise((r) => setTimeout(r, 60));
      });
  };
  const rename = (value: string) =>
    act(
      async () =>
        void fireEvent.input(screen.getByRole('textbox', { name: '개체 이름' }), {
          target: { value },
        }),
    );
  const name = () => (screen.getByRole('textbox', { name: '개체 이름' }) as HTMLInputElement).value;
  const asksBeforeLeaving = async () => {
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    await click('목록');
    return ask.mock.calls.length === 1;
  };

  it.each(['new', 'saved'])('저장(%s): 그대로 남고 저장 안 함으로 둔다', async (kind) => {
    await open(kind === 'new' ? 'new' : (await seed('가')).id);
    await rename('나');
    const finish = holdSaving();
    await click('저장');
    await rename('다');
    await act(async () => paste(png('late')));
    await waitFor(() => expect(photos()).toBe(1));
    await finish();
    expect(path()).toBe('');
    expect(name()).toBe('다');
    expect(photos()).toBe(1);
    expect(await asksBeforeLeaving()).toBe(true);
    // 다시 저장하면 같은 개체에 들어간다
    await click('저장');
    await settle();
    expect((await deps().individuals.list()).map((e) => e.value)).toMatchObject([
      { name: '다', images: [expect.any(String)] },
    ]);
  });

  it('저장: 넣고 있던 사진까지 저장한다', async () => {
    await open('new');
    await act(async () => {
      paste(png('a'));
      fireEvent.click(button('저장'));
    });
    await waitFor(() => expect(path()).toMatch(/^\/factors\/f/));
    const [saved] = await deps().individuals.list();
    expect(saved!.value.images).toHaveLength(1);
  });

  const confirmRemove = async () => {
    await click('삭제');
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: '삭제' }).at(-1)!);
    });
  };
  const individualsNow = async () => (await deps().individuals.list()).map((e) => e.value.name);

  it('임시 입력을 저장하는 동안 고치면 고친 값이 임시 입력에 남고, 삭제하면 저장된 개체도 지운다', async () => {
    await deps().draft.set({ individual: newIndividual(deps(), { name: '가' }) });
    await open('draft');
    const finish = holdSaving();
    await click('저장');
    await rename('나');
    await finish();
    expect(await individualsNow()).toEqual(['가']);
    expect((await deps().draft.get()).individual?.name).toBe('나');
    await confirmRemove();
    await waitFor(() => expect(path()).toBe('/factors'));
    expect(await individualsNow()).toEqual([]);
    expect((await deps().draft.get()).individual).toBeNull();
  });

  /** 사진 해석을 붙잡아 둔다 */
  const holdDecoding = () => {
    const decode = globalThis.createImageBitmap;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal('createImageBitmap', async (b: Blob) => (await gate, decode(b)));
    return () => {
      vi.stubGlobal('createImageBitmap', decode);
      release();
      return settle();
    };
  };

  it('사진을 넣는 중에 저장하고 나가도 앞서 넣은 사진까지 저장한다', async () => {
    const view = await open('new');
    await act(async () => paste(png('a')));
    await waitFor(() => expect(photos()).toBe(1));
    const finish = holdDecoding();
    await act(async () => paste(png('b')));
    await click('저장');
    view.unmount();
    await finish();
    await waitFor(async () => expect(await deps().individuals.list()).toHaveLength(1));
    const [saved] = await deps().individuals.list();
    expect(await deps().media.get(saved!.value.images[0]!)).toBeTruthy();
    await settle();
    expect(path()).toBe(''); // 떠난 화면이 주소를 옮기지 않는다
  });

  it('사진을 넣는 중에 저장하고 바로 삭제하면 개체가 되살아나지 않는다', async () => {
    await open((await seed('가')).id);
    const finish = holdDecoding();
    await act(async () => paste(png('a')));
    await click('저장');
    await confirmRemove();
    await finish();
    await waitFor(() => expect(path()).toBe('/factors'));
    await settle();
    expect(await individualsNow()).toEqual([]);
  });

  it('임시 저장: 그 사이 고치면 저장 안 함으로 둔다', async () => {
    await open('new');
    await rename('나');
    const finish = holdSaving();
    await click('임시 저장');
    await rename('다');
    await finish();
    expect(await asksBeforeLeaving()).toBe(true);
  });

  it('사진 나누기: 그 사이 고친 내용을 지우지 않고, 두 번 눌러도 한 번만 나눈다', async () => {
    await open('new');
    await act(async () => paste(png('a'), png('b')));
    await waitFor(() => expect(photos()).toBe(2));
    const finish = holdSaving();
    const split = screen.getAllByRole('button', { name: '다른 개체로' })[0]!;
    await act(async () => {
      fireEvent.click(split);
      fireEvent.click(split);
    });
    await rename('다');
    await act(async () => paste(png('c')));
    await waitFor(() => expect(photos()).toBe(3));
    await finish();
    expect(name()).toBe('다');
    expect(photos()).toBe(2);
    expect(await deps().individuals.list()).toHaveLength(1);
  });
});

describe('편집기: 인자 칩', () => {
  it('분류를 직접 골랐을 때만 고른 분류로 저장한다', async () => {
    const ind = await seed('가', { factors: [entry('r1', '스피드', 2), entry('r2', '중거리', 1)] });
    await open(ind.id);
    const pick = (label: string, value: string) =>
      act(
        async () =>
          void fireEvent.change(screen.getByRole('combobox', { name: label }), {
            target: { value },
          }),
      );
    await click(/스피드/);
    expect((screen.getByRole('combobox', { name: '분류' }) as HTMLSelectElement).value).toBe(
      'auto',
    );
    await pick('별', '3');
    await click('적용');
    await click(/중거리/);
    await pick('분류', 'other');
    await click('적용');
    await click('저장');
    await settle();
    const [a, b] = (await deps().individuals.get(ind.id))!.factors;
    expect([a!.stars, a!.category]).toEqual([3, undefined]);
    expect(b!.category).toBe('other');
    // 고른 분류는 다시 열어도 그대로이고, 자동으로 되돌릴 수 있다
    await click(/중거리/);
    expect((screen.getByRole('combobox', { name: '분류' }) as HTMLSelectElement).value).toBe(
      'other',
    );
    await pick('분류', 'auto');
    await click('적용');
    await click('저장');
    await settle();
    expect((await deps().individuals.get(ind.id))!.factors[1]!.category).toBeUndefined();
  });

  it('이름을 다른 줄과 같게 고치면 충돌을 보이고, 칩을 한 번 고쳐 풀 수 있다(D273)', async () => {
    const ind = await seed('가', { factors: [entry('r1', '스피드', 2), entry('r2', '파워', 3)] });
    await open(ind.id);
    await click(/파워/);
    await act(
      async () =>
        void fireEvent.input(screen.getByLabelText('이름'), { target: { value: '스피드' } }),
    );
    await click('적용');
    await click(/스피드/);
    expect(screen.getByText(/별 수가 서로 달라요/)).toBeTruthy();
    const stars = screen.getByRole('combobox', { name: '별' });
    await act(async () => void fireEvent.change(stars, { target: { value: '3' } }));
    await act(
      async () => void fireEvent.click(screen.getByRole('checkbox', { name: '이름과 별 확인' })),
    );
    await click('적용');
    expect(screen.getByRole('button', { name: /스피드/ }).textContent).toContain('★★★');
    await click('저장');
    await settle();
    expect((await deps().individuals.get(ind.id))!.factors).toMatchObject([
      { name: '스피드', stars: 3, reviewed: true },
    ]);
  });

  it('칩을 눌러 별을 고치면 바뀌고, 삭제하면 빠진다', async () => {
    const ind = await seed('가', { factors: [entry('r1', '스피드', 2), entry('r2', '파워', 1)] });
    await open(ind.id);
    await click(/스피드/);
    const stars = screen.getByRole('combobox', { name: '별' });
    await act(async () => void fireEvent.change(stars, { target: { value: '3' } }));
    await click('적용');
    expect(screen.getByRole('button', { name: /스피드/ }).textContent).toContain('★★★');
    await click(/파워/);
    const dialog = screen.getByRole('dialog', { name: '인자 수정' });
    const remove = [...dialog.querySelectorAll('button')].find((b) => b.textContent === '삭제')!;
    await act(async () => void fireEvent.click(remove));
    expect(screen.queryByRole('button', { name: /파워/ })).toBeNull();
  });
});

describe('목록', () => {
  const heads = () => screen.getAllByRole('columnheader').map((h) => h.textContent);

  it('요약·분류별 열과 값, 비교 고르기', async () => {
    await seed('가', { factors: [entry('r1', '스피드', 3), entry('r2', '중거리', 2)] });
    await seed('나', { factors: [] });
    await waitFor(() => expect(individuals.value).toHaveLength(2));
    await open('');
    expect(heads()).toEqual([
      '비교',
      '개체',
      '판정',
      '목표 점수',
      '청',
      '적',
      '녹',
      '흰',
      '히든',
      '마장 판정',
    ]);
    const row = screen.getByRole('row', { name: /^가 비교/ });
    expect([...row.querySelectorAll('td')].slice(3).map((c) => c.textContent)).toEqual([
      '—',
      '3★',
      '2★',
      '—',
      '—',
      '—',
      '유효 1, 제외 0, 확인 1',
    ]);
    const compare = () => button(/^비교/) as HTMLButtonElement;
    expect(compare().disabled).toBe(true);
    for (const box of ['가 비교', '나 비교'])
      await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: box })));
    await waitFor(() => expect(compare().disabled).toBe(false));
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: '분류별' })));
    expect(heads()).toHaveLength(16);
    expect(heads().at(4)).toBe('청인자');
  });

  it('계승 전용: 줄에서 켜고 끄고, 걸러 보는 것은 켰을 때만 한다(B12)', async () => {
    await seed('가', { cardId: '100101' });
    await seed('나', { cardId: '100101' });
    await waitFor(() => expect(individuals.value).toHaveLength(2));
    await open('');
    const tag = (name: string) => button(`${name} 계승 전용`);
    const pressed = (name: string) => tag(name).getAttribute('aria-pressed');
    const filter = () => screen.getByRole('checkbox', { name: '계승 전용만' }) as HTMLInputElement;
    const names = () => screen.queryAllByRole('button', { name: / 계승 전용$/ }).length;
    expect([pressed('가'), pressed('나'), filter().checked]).toEqual(['false', 'false', false]);
    expect(screen.getByText('개체 2개')).toBeTruthy();

    await act(async () => void fireEvent.click(tag('가')));
    await waitFor(() => expect(pressed('가')).toBe('true'));
    expect([pressed('나'), names(), path()]).toEqual(['false', 2, '']); // 줄을 열지 않는다
    await act(async () => void fireEvent.click(filter()));
    await waitFor(() => expect(names()).toBe(1));
    expect(screen.getByText('개체 2개 중 1개')).toBeTruthy();
    await act(async () => void fireEvent.click(tag('가')));
    expect(await screen.findByText('조건에 맞는 개체가 없어요')).toBeTruthy();
    await act(async () => void fireEvent.click(filter()));
    await waitFor(() => expect(names()).toBe(2));
    expect(individuals.value.some((i) => 'inheritOnly' in i)).toBe(false);
  });

  it('폰에서도 읽게: 열의 뜻과 비교할 수 없는 이유는 글자로 적는다(D63)', async () => {
    await seed('가', { factors: [entry('r1', '스피드', 3), entry('r2', '파워', 2, false)] });
    await seed('나', { factors: [entry('r1', '스피드', 1)] });
    await waitFor(() => expect(individuals.value).toHaveLength(2));
    const { container } = await open('');
    await deps().prefs.set({ ...(await deps().prefs.get()), compare: [] });
    const hint = await screen.findByText('개체를 2개 이상 골라 비교해요');
    expect(button(/^비교/).getAttribute('aria-describedby')).toBe(hint.id);
    await click('마장 판정 뜻');
    expect(screen.getByText(/^마장 판정: 유효는 목표 대회와 각질에서 쓰이는 인자/)).toBeTruthy();
    // 걸러서 표가 비어도 이유는 남는다
    const passOnly = screen.getByRole('checkbox', { name: '통과만' });
    await act(async () => void fireEvent.click(passOnly));
    await screen.findByText('조건에 맞는 개체가 없어요');
    expect(screen.getByText('개체를 2개 이상 골라 비교해요')).toBeTruthy();
    await act(async () => void fireEvent.click(passOnly));
    await screen.findByRole('checkbox', { name: '가 비교' });
    for (const box of ['가 비교', '나 비교'])
      await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: box })));
    await waitFor(() => expect(screen.queryByText('개체를 2개 이상 골라 비교해요')).toBeNull());
    await click(/^비교/);
    // 유효는 표시가 없고, 확인 전이면 ?가 붙는다. 뜻은 범례에 있다
    expect(screen.getByText(/^표시 없음은 유효, ×는 불일치/)).toBeTruthy();
    const drawer = screen.getByRole('dialog', { name: '개체 2개 비교' });
    const cells = (name: string) =>
      [...drawer.querySelectorAll('tbody tr')]
        .find((r) => r.textContent!.includes(name))!
        .querySelectorAll('td');
    expect([...cells('스피드')].slice(1).map((c) => c.textContent)).toContain('★★★');
    expect([...cells('파워')].slice(1).map((c) => c.textContent)).toContain('★★☆?확인 필요');
    expect(container.querySelectorAll('th [title], td [title]:not(.uma-badge)')).toHaveLength(0);
  });

  it('붙여넣은 사진을 새 개체 편집기로 넘긴다', async () => {
    await open('');
    paste(png('a'));
    expect(path()).toBe('/factors/new');
    expect(pastedImages.value).toHaveLength(1);
    cleanup();
    await open('new');
    await waitFor(() => expect(photos()).toBe(1));
    expect(pastedImages.value).toHaveLength(0);
  });
});

describe('목록: 더보기 메뉴', () => {
  /** 실제로 누를 때처럼 pointerdown부터 보낸다(메뉴는 바깥의 pointerdown으로 닫힌다) */
  const press = (el: HTMLElement) =>
    act(async () => {
      fireEvent.pointerDown(el);
      el.focus();
      fireEvent.click(el);
    });

  it.each(['닫기', '저장'])(
    '[기준] 창을 [%s]로 닫으면 포커스가 [더보기]로 돌아온다(D159)',
    async (closer) => {
      await open('');
      await press(button('더보기'));
      await press(button('기준'));
      // 창을 열 때 메뉴는 닫힌다
      expect(screen.queryByRole('dialog', { name: '더보기' })).toBeNull();
      const dialog = screen.getByRole('dialog', { name: '판정 기준' });
      await press(within(dialog).getByRole('button', { name: closer }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(document.activeElement).toBe(button('더보기'));
    },
  );
});
