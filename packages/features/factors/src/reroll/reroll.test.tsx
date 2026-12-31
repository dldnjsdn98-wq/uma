// @vitest-environment jsdom
/** 재획득 화면: 회차 넣기 → 비교 → 남긴 회차를 개체로 등록(저장소는 메모리, 인식은 가짜) */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { computed } from '@preact/signals';
import { buildFactorCatalog } from '@uma/domain/factors';
import type { RerollPickSummary, RerollReading } from '../selectors.ts';
import { initRuntime, persisted, startFeatures, usePlatform } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';

const fake = vi.hoisted(() => ({
  rows: [] as unknown[],
  files: 1,
  recognized: 0,
  /** 사진 해석. 기본은 바로 끝난다 */
  decode: null as null | (() => Promise<{ width: number; height: number; close(): void }>),
}));
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    activeGoalProfile: signal(null),
    goalProfileStatus: signal('none'),
    activeGoalAdjustments: signal(null),
    goalList: signal([]),
  };
});
const skill = (id: string, name: string, condition = '') => ({
  id,
  name,
  localized: true,
  rarity: 1,
  category: null,
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [{ precondition: '', condition }],
  hintSupports: [],
  eventSupports: [],
});
vi.mock('../data.ts', () => ({
  loadCatalog: async () =>
    buildFactorCatalog({
      skills: [
        skill('1', '심퍼시', 'same_skill_horse_count>=5'),
        skill('2', '질주'),
        skill('3', '코너'),
        skill('4', '직선'),
        skill('5', '외톨이'),
        skill('6', '쓸모없음'),
      ] as never,
      details: [],
      catalog: { items: [], raceNames: [] },
    }),
  loadGuides: async () => [],
}));
const marks = vi.hoisted(() => ({ required: new Set<string>(), bookmarks: new Set<string>() }));
vi.mock('@uma/feature-skills/selectors', () => ({
  requiredSkills: {
    get value() {
      return marks.required;
    },
  },
  skillBookmarks: {
    get value() {
      return marks.bookmarks;
    },
  },
}));
vi.mock('../recognize/run.ts', () => ({
  recognizeInApp: async () => (
    fake.recognized++,
    { rows: fake.rows, raw: [], skipped: 0, unsure: [] }
  ),
  showRecognizeFailure: (_e: unknown, aborted: boolean) =>
    aborted ? toast.show('취소') : toast.error('실패'),
}));
vi.mock('../image-io.ts', async (orig) => ({
  ...(await orig<object>()),
  autoCrop: () => null,
}));
vi.mock('../photo-input.ts', async (orig) => ({
  ...(await orig<object>()),
  photoForRecognize: async () => ({
    image: { width: 1, height: 1, data: new Uint8ClampedArray(4) },
    detail: false,
  }),
}));

const { toast } = await import('@uma/ui');
const { activeGoalProfile, goalProfileStatus } = await import('@uma/feature-goal/selectors');
const { default: factors } = await import('../index.ts');
const { default: FactorsPage } = await import('../FactorsPage.tsx');
const { catalog, deps, ensureCatalog } = await import('../state.ts');
const { rerollPickFor } = await import('../selectors.ts');
const { prefsStore } = await import('../store.ts');
const { addRerollRound } = await import('./actions.ts');
const { rerolls } = await import('./state.ts');

const path = () => location.hash.replace(/^#/, '');
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 60)));
const click = async (name: string | RegExp, root?: HTMLElement) => {
  const q = root ? within(root) : screen;
  await act(async () => void fireEvent.click(q.getAllByRole('button', { name }).at(-1)!));
  await settle();
};
const open = async (subpath: string) => {
  cleanup();
  render(<FactorsPage subpath={subpath} query={new URLSearchParams()} {...({} as object)} />);
  await settle();
};
const openById = () => open(path().replace('/factors/', ''));
const typeText = async (value: string) => {
  if (!screen.queryByRole('textbox', { name: '텍스트로 추가' })) await click('텍스트로 추가');
  fireEvent.input(screen.getByRole('textbox', { name: '텍스트로 추가' }), { target: { value } });
  await click('추가');
};
const bodyRows = () =>
  within(screen.getByRole('table', { name: '재획득 비교' }))
    .getAllByRole('row')
    .slice(1)
    .map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent));
const saved = async () => (await deps().rerolls.list())[0]!.value;

beforeAll(async () => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  vi.stubGlobal(
    'createImageBitmap',
    async () => fake.decode?.() ?? { width: 10, height: 10, close() {} },
  );
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: {
      kind: 'web',
      info: { appVersion: '0' },
      files: {
        open: async () =>
          Array.from({ length: fake.files }, () => new Blob(['x'], { type: 'image/png' })),
      },
    },
  } as never);
  await startFeatures([factors]);
  await ensureCatalog();
});
beforeEach(async () => {
  await deps().rerolls.clear();
  await deps().individuals.clear();
  await deps().prefs.set({
    ...(await deps().prefs.get()),
    criteria: {
      minSkills: 0,
      minHidden: 0,
      required: [
        { name: '스피드', stars: 3 },
        { name: '중거리', stars: 2 },
      ],
    },
  });
  await waitFor(() => expect(rerolls.value).toEqual([]));
});
afterEach(cleanup);

describe('회차 추천(FAC-11)', () => {
  const PROFILE = {
    skills: [],
    index: {},
    balance: [],
    statProfile: { weights: { speed: 0.4, stamina: 0.2, power: 0.2, guts: 0.1, wit: 0.1 } },
    race: { ground: 1, status: 'confirmed' },
    course: { distanceType: 'middle', trackName: '' },
    goal: { id: 'g', name: '목표', pace: '2', target: { kind: 'custom' } },
  };
  const setGoal = (profile: unknown, status: string) => {
    (activeGoalProfile as { value: unknown }).value = profile;
    (goalProfileStatus as { value: unknown }).value = status;
  };
  const noRequired = async () => {
    await deps().prefs.set({
      ...(await deps().prefs.get()),
      criteria: { minSkills: 0, minHidden: 0, required: [] },
    });
    await waitFor(() =>
      expect(persisted(prefsStore).value.value.criteria.required).toHaveLength(0),
    );
  };
  /** 화면에서 읽어 보낸 것처럼 넣는다(모두 확인 전) */
  const send = async (rounds: Record<number, [string, 1 | 2 | 3 | null][]>, partial?: number) => {
    let id: string | undefined;
    for (const [round, rows] of Object.entries(rounds))
      ({ rerollId: id } = await addRerollRound(
        deps(),
        {
          ...(id ? { rerollId: id } : {}),
          round: Number(round),
          factors: rows.map(([name, stars]) => ({ name, stars })),
          complete: Number(round) !== partial,
          source: 'capture',
        },
        null,
      ));
    await waitFor(() =>
      expect(rerolls.value?.[0]?.rounds).toHaveLength(Object.keys(rounds).length),
    );
    await open(`reroll/${id}`);
  };
  const panel = () => screen.getByRole('region', { name: '회차 추천' });
  /** 단추를 뺀 글자 */
  const text = () => {
    const shown = panel().cloneNode(true) as HTMLElement;
    for (const b of shown.querySelectorAll('button')) b.remove();
    return shown.textContent;
  };
  afterEach(() => setGoal(null, 'none'));

  it('조건 인자가 없어도 목표가 있으면 추천과 까닭을 표보다 위에 보인다. 모두 확인 전이어도 나온다', async () => {
    await noRequired();
    setGoal(PROFILE, 'ready');
    await send(
      {
        0: [['근성', 1]],
        1: [['스피드', 3]],
        3: [
          ['잔디', 3],
          ['중거리', 3],
        ],
      },
      0,
    );
    expect(text()).toBe(
      '재획득 3을 추천해요재획득 1보다 적인자(잔디 3★)가 목표에 더 맞아요' +
        '대안: 재획득 1. 청인자(스피드 3★)가 더 좋아요덜 읽은 회차는 뺐어요(기존 인자)',
    );
    const table = screen.getByRole('table', { name: '재획득 비교' });
    expect(panel().compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  /** 가치가 있는 스킬 넷과 0에 가까운 하나 */
  const valued = {
    ...PROFILE,
    skills: ['1', '2', '3', '4', '5', '6'].map((skillId, i) => ({
      skillId,
      suitable: true,
      obtainable: true,
      category: 'speed',
      score: [0.27, 0.9, 0.8, 0.7, 0.6, 0.01][i],
      grade: i === 5 ? 'none' : 'nice',
      guideRank: null,
      reasons: [],
    })),
    index: { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5 },
  };
  const row = (name: string) =>
    within(screen.getByRole('table', { name: '재획득 비교' }))
      .getAllByRole('row')
      .find((r) => r.textContent!.startsWith(name))!;
  const cells = (name: string) =>
    [...row(name).querySelectorAll('td')].slice(1).map((c) => c.textContent);

  it('회차마다 청·적·녹의 별, 유효 스킬의 수와 이름, 전체 수를 보인다. 순위 칸은 없다', async () => {
    await noRequired();
    setGoal(valued, 'ready');
    await send({
      0: [
        ['근성', 1],
        ['심퍼시', 2],
        ['쓸모없음', 3],
      ],
      1: [
        ['스피드', 3],
        ['잔디', 2],
        ['질주', 2],
        ['코너', 1],
        ['직선', 1],
        ['외톨이', 1],
      ],
    });
    expect(screen.queryByRole('columnheader', { name: '순위' })).toBeNull();
    expect(row('재획득 1').textContent).toContain('추천');
    expect(cells('재획득 1')).toEqual([
      '스피드 3★잔디 2★',
      '유효 4종질주 2★, 코너 1★, 직선 1★ 외\u00a01종모두 보기',
      '6종',
    ]);
    // 추천 회차에 없는 유효 스킬을 따로 보인다. 가치가 거의 없는 스킬은 세지 않는다
    expect(cells('기존 인자')).toEqual(['근성 1★', '유효 1종심퍼시 2★모두 추천에 없음', '3종']);
    expect(text()).toBe(
      '재획득 1을 추천해요기존 인자보다 유효 스킬이 3종 더 많고 적인자(잔디 2★)가 목표에 더 맞아요',
    );
    // 펴면 모두 보인다. 단추를 눌러도 회차가 열리지 않는다
    const more = within(row('재획득 1')).getAllByRole('button', { name: /모두 보기/ });
    await act(async () => void fireEvent.click(more.at(-1)!));
    expect(cells('재획득 1')[1]).toBe('유효 4종질주 2★코너 1★직선 1★외톨이 1★접기');
    expect(screen.queryByRole('dialog', { name: '재획득 1' })).toBeNull();
  });

  it('더 많은 종 수와 없는 스킬의 이름을 따로 말한다. 유효 스킬이 가장 많은 회차는 대안이고 왜 추천이 아닌지 밝힌다', async () => {
    await noRequired();
    setGoal(valued, 'ready');
    await send({
      0: [
        ['질주', 3],
        ['코너', 3],
        ['직선', 3],
        ['중거리', 3],
        ['잔디', 3],
      ],
      1: [
        ['질주', 3],
        ['심퍼시', 3],
        ['중거리', 3],
        ['잔디', 3],
      ],
      2: [
        ['질주', 3],
        ['코너', 3],
        ['직선', 3],
        ['외톨이', 3],
        ['심퍼시', 3],
      ],
    });
    expect(text()).toBe(
      '기존 인자를 추천해요재획득 1보다 유효 스킬이 1종 더 많아요. 재획득 1에 없는 것: 코너, 직선' +
        '대안: 재획득 2. 유효 5종으로 가장 많지만 적인자는 추천(중거리 3★)이 더 맞아요',
    );
  });

  it('추천이 견준 회차가 유효 스킬이 가장 많은 회차면 같은 까닭을 되풀이하지 않는다', async () => {
    await noRequired();
    setGoal(valued, 'ready');
    await send({
      0: [
        ['질주', 3],
        ['중거리', 3],
        ['잔디', 3],
      ],
      1: [
        ['질주', 1],
        ['코너', 1],
        ['직선', 1],
        ['외톨이', 1],
      ],
    });
    expect(text()).toBe(
      '기존 인자를 추천해요재획득 1보다 적인자(중거리 3★)가 목표에 더 맞아요' +
        '대안: 재획득 1. 유효 스킬이 3종 더 많아요. 추천에 없는 것: 코너, 직선 외\u00a01종',
    );
  });

  it('점수가 더 높은 회차가 대안이면, 유효 스킬이 가장 많은 회차의 까닭은 따로 한 줄로 보인다', async () => {
    setGoal(valued, 'ready');
    const required = persisted(prefsStore).value.value.criteria.required;
    expect(required).not.toHaveLength(0);
    await send({
      0: required.map((q): [string, 3] => [q.name, 3]),
      1: [
        ['중거리', 3],
        ['잔디', 3],
        ['질주', 3],
        ['코너', 3],
      ],
      2: [
        ['질주', 1],
        ['코너', 1],
        ['직선', 1],
        ['외톨이', 1],
        ['심퍼시', 1],
      ],
    });
    expect(text()).toMatch(
      /대안: 재획득 1\. .+재획득 2: 유효 5종으로 가장 많지만 조건 인자는 0\/\d만 채웠어요$/,
    );
  });

  it('북마크한 스킬은 앞에 오고, 목표가 없어도 유효로 센다', async () => {
    await noRequired();
    marks.bookmarks = new Set(['1']);
    try {
      setGoal(valued, 'ready');
      await send({
        0: [
          ['질주', 3],
          ['심퍼시', 1],
        ],
        1: [['스피드', 3]],
      });
      expect(cells('기존 인자')[1]).toContain('유효 2종심퍼시 1★, 질주 3★');
      cleanup();
      setGoal(null, 'none');
      await openAgain();
      expect(cells('기존 인자')[1]).toContain('유효 1종심퍼시 1★');
    } finally {
      marks.bookmarks = new Set();
    }
  });

  describe('rerollPickFor(버블)', () => {
    type Rows = [string, 1 | 2 | 3 | null][];
    /** 화면에서 읽어 둔 회차 */
    const read = (n: number, rows: Rows, complete = true): RerollReading => ({
      round: n,
      complete,
      factors: rows.map(([name, stars]) => ({ name, stars })),
    });
    /** 비교 화면에 보이는 추천. 버블의 답과 같은 글자여야 한다 */
    const same = (s: RerollPickSummary | null) => {
      expect(text()).toBe(
        [s!.title, s!.text, s!.more, s!.passed, s!.note].filter(Boolean).join(''),
      );
    };
    const sets: Record<string, Record<number, Rows>> = {
      '추천과 대안': {
        0: [['근성', 1]],
        1: [['스피드', 3]],
        3: [
          ['잔디', 3],
          ['중거리', 3],
        ],
      },
      비슷함: {
        0: [
          ['스피드', 3],
          ['근성', 1],
        ],
        1: [['스피드', 3]],
      },
      '확인 필요': { 0: [['스피드', 2]], 1: [['중거리', null]] },
      '유효 스킬 이름': {
        0: [
          ['질주', 3],
          ['심퍼시', 2],
          ['코너', 3],
        ],
        1: [['근성', 1]],
      },
    };

    it.each(Object.keys(sets))('같은 회차면 비교 화면과 같은 추천이 나온다: %s', async (k) => {
      await noRequired();
      setGoal(valued, 'ready');
      const rounds = Object.entries(sets[k]!).map(([n, rows]) => read(Number(n), rows));
      const s = rerollPickFor(rounds, null);
      await send(sets[k]!);
      same(s);
    });

    it('조건 인자와 덜 읽은 회차도 비교 화면과 같다', async () => {
      const rows: Record<number, Rows> = {
        0: [['스피드', 3]],
        1: [
          ['스피드', 3],
          ['중거리', 2],
        ],
        2: [['스피드', 3]],
      };
      const s = rerollPickFor(
        Object.entries(rows).map(([n, r]) => read(Number(n), r, n !== '2')),
        null,
      );
      expect(s).toEqual({
        kind: 'pick',
        title: '재획득 1을 추천해요',
        text: '조건 인자를 모두 채운 회차는 이것뿐이에요',
        more: null,
        passed: null,
        note: '덜 읽은 회차는 뺐어요(재획득 2)',
      });
      await send(rows, 2);
      same(s);
    });

    it('보낸 묶음에 이어 읽으면 합치고, 같은 회차는 하나로 본다. 보낸 뒤의 비교 화면과 같다', async () => {
      await noRequired();
      setGoal(valued, 'ready');
      await send({ 0: [['스피드', 1]], 1: [['잔디', 1]] });
      const id = rerolls.value![0]!.id;
      const fresh = [
        read(1, [
          ['잔디', 3],
          ['중거리', 3],
        ]),
        read(2, [['근성', 1]]),
      ];
      const s = rerollPickFor(fresh, id);
      expect(s!.title).toBe('재획득 1을 추천해요');
      // 지워진 묶음이면 넘긴 회차만으로 견준다
      expect(rerollPickFor(fresh, 'gone')).toEqual(rerollPickFor(fresh, null));
      // 다른 묶음의 회차와는 섞지 않는다
      expect(rerollPickFor([fresh[1]!], null)).toBeNull();
      for (const { round, factors, complete } of fresh)
        await addRerollRound(
          deps(),
          { rerollId: id, round, factors: [...factors], complete, source: 'capture' },
          null,
        );
      await waitFor(() => expect(rerolls.value![0]!.rounds).toHaveLength(3));
      await openAgain();
      same(s);
    });

    it('회차가 하나거나 목표를 계산하는 중이면 null, 근거가 없으면 할 일을 알린다. computed 안에서 반응한다', async () => {
      await noRequired();
      const two = [read(0, [['스피드', 3]]), read(1, [['근성', 1]])];
      const s = computed(() => rerollPickFor(two, null));
      expect(rerollPickFor(two.slice(0, 1), null)).toBeNull();
      expect(s.value).toMatchObject({
        kind: 'none',
        text: '목표를 정하면 추천이 나와요',
        more: null,
      });
      setGoal(null, 'loading');
      expect(s.value).toBeNull();
      setGoal(valued, 'ready');
      expect(s.value!.title).toBe('기존 인자를 추천해요');
      expect(rerollPickFor([two[0]!, read(1, [], false)], null)).toMatchObject({
        text: '끝까지 넣은 회차가 둘 이상이면 추천이 나와요',
        note: '덜 읽은 회차는 뺐어요(재획득 1)',
      });
    });

    it('인자 사전을 못 읽었으면 읽기를 시작하고 null, 읽으면 다시 계산한다', async () => {
      await noRequired();
      setGoal(valued, 'ready');
      const s = computed(() =>
        rerollPickFor([read(0, [['스피드', 3]]), read(1, [['근성', 1]])], null),
      );
      const stop = s.subscribe(() => {});
      catalog.value = null;
      expect(s.value).toBeNull();
      await waitFor(() => expect(s.value?.title).toBe('기존 인자를 추천해요'));
      stop();
    });
  });

  it('조건 인자를 더 채운 회차를 추천한다', async () => {
    await send({
      0: [['스피드', 3]],
      1: [
        ['스피드', 3],
        ['중거리', 2],
      ],
    });
    expect(text()).toBe('재획득 1을 추천해요조건 인자를 모두 채운 회차는 이것뿐이에요');
  });

  it('별을 확인해야 정할 수 있으면 그 회차를 열게 한다', async () => {
    await send({ 0: [['스피드', 2]], 1: [['스피드', null]] });
    expect(text()).toContain('재획득 1의 스피드 별을 확인하면 정할 수 있어요');
    await click('재획득 1 열기');
    expect(screen.getByRole('dialog', { name: '재획득 1' })).toBeTruthy();
  });

  it('정할 것이 없으면 무엇을 하면 되는지 한 줄과 단추 하나', async () => {
    const buttons = () =>
      within(panel())
        .getAllByRole('button')
        .map((b) => b.textContent);
    await noRequired();
    await send({ 0: [['스피드', 3]] });
    expect([text(), buttons()]).toEqual(['다른 회차도 넣으면 추천이 나와요', ['재획득 1 추가']]);
    await deps().rerolls.clear();
    await send({ 0: [['스피드', 3]], 1: [['스피드', 1]] });
    expect(buttons()).toEqual(['목표 정하기', '재획득 2 추가']);
    await click('목표 정하기', panel());
    expect(path()).toBe('/goal');
    cleanup();
    // 목표를 계산하는 중에는 '목표를 정하면'이라고 하지 않는다
    setGoal(null, 'loading');
    await openAgain();
    expect(screen.queryByRole('region', { name: '회차 추천' })).toBeNull();
  });
  const openAgain = () => open(`reroll/${rerolls.value![0]!.id}`);
});

describe('재획득 비교 화면', () => {
  it('회차를 넣고 비교한 뒤, 남긴 회차만 개체로 등록한다', async () => {
    await open('reroll');
    await click('새 육성');
    expect(path()).toMatch(/^\/factors\/reroll\/rr/);
    await openById();
    expect(screen.getByRole('heading', { level: 1, name: '재획득 비교' })).toBeTruthy();
    await click('기존 인자 추가');
    await typeText('스피드 1\n중거리 2');
    await act(
      async () => void fireEvent.click(screen.getByRole('checkbox', { name: '끝까지 넣음' })),
    );
    await settle();
    await click('재획득 1 추가');
    await typeText('스피드 3\n중거리 3');
    // 회차 칸에는 폰에서만 보이는 둘째 줄(부족한 목표)이 붙어 있다
    // 끝까지 넣었다고 하기 전에는 모두 채웠어도 순위가 없다
    expect(bodyRows()).toEqual([
      [
        '1위',
        '기존 인자스피드 1/3★스피드 1★중거리 2★전체 2종',
        '1/2 채움',
        '스피드 1/3★',
        '스피드 1★중거리 2★',
        '2종',
      ],
      [
        '—',
        '재획득 1덜 읽음스피드 3★중거리 3★전체 2종',
        '모두 채움',
        '',
        '스피드 3★중거리 3★',
        '2종',
      ],
    ]);
    await act(
      async () => void fireEvent.click(screen.getByRole('checkbox', { name: '끝까지 넣음' })),
    );
    await settle();
    expect(bodyRows().map((r) => r.slice(0, 2))).toEqual([
      ['1위', '재획득 1추천스피드 3★중거리 3★전체 2종'],
      ['2위', '기존 인자스피드 1/3★스피드 1★중거리 2★전체 2종'],
    ]);

    await click('남긴 회차로 표시');
    await click('개체로 등록');
    const individuals = (await deps().individuals.list()).map((e) => e.value);
    expect(individuals).toMatchObject([
      { name: '육성 결과', source: 'reroll', factors: [{ stars: 3 }, { stars: 3 }] },
    ]);
    expect(await saved()).toMatchObject({ keptRound: 1, individualId: individuals[0]!.id });
    await click('개체 열기');
    expect(path()).toBe(`/factors/${individuals[0]!.id}`);
  });

  it('사진에서 읽은 줄을 더하고, 칩으로 고치면 화면을 다시 읽어도 남는다', async () => {
    const { rerollId } = await addRerollRound(
      deps(),
      { round: 0, factors: [{ name: '파워', stars: 1 }], complete: true, source: 'capture' },
      null,
    );
    await open(`reroll/${rerollId}`);
    await act(async () => void fireEvent.click(screen.getByText('기존 인자')));
    fake.rows = [{ name: '스피드', stars: 2, reviewed: false, sources: [], origin: 'ocr' }];
    await click('사진 인식');
    expect((await saved()).rounds[0]!.factors.map((f) => f.name)).toEqual(['파워', '스피드']);

    await click(/파워/);
    fireEvent.change(screen.getByRole('combobox', { name: '별' }), { target: { value: '3' } });
    await click('적용');
    await addRerollRound(
      deps(),
      { rerollId, round: 0, factors: [{ name: '파워', stars: 1 }], complete: true, source: 'x' },
      null,
    );
    const [power, ...rest] = (await saved()).rounds[0]!.factors;
    expect([power!.name, power!.stars, rest.length]).toEqual(['파워', 3, 0]);
    expect(power!.category).toBeUndefined(); // 자동 분류를 고른 분류로 굳히지 않는다
  });

  it.each(['취소', '서랍 닫기'])(
    '사진을 읽는 중에 그만두면(%s) 남은 사진을 읽지 않고 실패도 알리지 않는다(D77)',
    async (how) => {
      const { rerollId } = await addRerollRound(
        deps(),
        { round: 0, factors: [{ name: '파워', stars: 1 }], complete: true, source: 'capture' },
        null,
      );
      await open(`reroll/${rerollId}`);
      await act(async () => void fireEvent.click(screen.getByText('기존 인자')));
      await settle();
      let decoded = 0;
      const close = vi.fn();
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      fake.files = 3;
      fake.recognized = 0;
      fake.decode = async () => {
        decoded++;
        await gate;
        return { width: 99_999, height: 99_999, close }; // 끝까지 가면 '너무 큼' 알림이 뜨는 크기
      };
      const show = vi.spyOn(toast, 'show');
      const error = vi.spyOn(toast, 'error');
      await click('사진 인식');
      expect(decoded).toBe(1);
      await click(how === '취소' ? '취소' : '닫기');
      release();
      await settle();
      expect([decoded, close.mock.calls.length, fake.recognized]).toEqual([1, 1, 0]);
      expect(error).not.toHaveBeenCalled();
      // 직접 누른 [취소]만 한 번 답한다. 떠난 화면은 조용하다
      expect(show).toHaveBeenCalledTimes(how === '취소' ? 1 : 0);
      fake.files = 1;
      fake.decode = null;
    },
  );

  it('빈 이름으로 추가하면 줄이 남지 않고, 회차와 묶음을 지울 수 있다', async () => {
    const { rerollId } = await addRerollRound(
      deps(),
      { round: 0, factors: [{ name: '파워', stars: 1 }], complete: true, source: 'capture' },
      null,
    );
    await open(`reroll/${rerollId}`);
    await act(async () => void fireEvent.click(screen.getByText('기존 인자')));
    await settle();
    await click('인자 추가');
    await click('적용');
    expect((await saved()).rounds[0]!.factors).toHaveLength(1);
    await click('회차 삭제');
    await click('회차 삭제');
    expect((await saved()).rounds).toHaveLength(0);
    await click('묶음 삭제');
    await click('묶음 삭제');
    expect(await deps().rerolls.list()).toHaveLength(0);
    expect(path()).toBe('/factors/reroll');
  });

  it('인자별 표: 별 수를 모르거나 엇갈린 인자는 글자로 표시하고 범례를 둔다(D63)', async () => {
    const add = (round: number, factors: { name: string; stars: 1 | 2 | 3 }[], rerollId?: string) =>
      addRerollRound(deps(), { rerollId, round, factors, complete: true, source: 'capture' }, null);
    const { rerollId } = await add(0, [{ name: '파워', stars: 1 }]);
    await add(1, [{ name: '근성', stars: 2 }], rerollId);
    await open(`reroll/${rerollId}`);
    await click('인자별로 보기');
    const matrix = () => screen.getByRole('table', { name: '인자별로 보기' });
    expect(matrix().textContent).not.toContain('?');
    expect(screen.queryByText(/별 수를 모르거나/)).toBeNull();
    await act(async () => {
      await add(
        2,
        [2, 3].map((stars) => ({ name: '지능', stars: stars as 2 | 3 })),
        rerollId,
      );
    });
    await settle();
    expect(matrix().textContent).toContain('☆☆☆?별 수 확인 필요');
    expect(screen.getByText('☆☆☆ ?는 별 수를 모르거나 엇갈린 인자')).toBeTruthy();
    expect(document.querySelectorAll('td [title]:not(.uma-badge)')).toHaveLength(0);
  });

  it('화면을 읽을 수 있는 곳에서만 [화면에서 읽기] 입구를 둔다', async () => {
    const platform = usePlatform() as { capture?: object };
    await open('reroll');
    expect(screen.queryByRole('button', { name: '화면에서 읽기' })).toBeNull();
    cleanup();
    platform.capture = {};
    try {
      await open('reroll');
      await click('화면에서 읽기');
      expect(location.hash).toBe('#/import/live');
      cleanup();
      // 묶음이 있을 때도 같은 자리에 있다
      await addRerollRound(
        deps(),
        { round: 0, factors: [], complete: false, source: 'capture' },
        null,
      );
      await waitFor(() => expect(rerolls.value).toHaveLength(1));
      await open('reroll');
      expect(screen.getByRole('button', { name: '화면에서 읽기' })).toBeTruthy();
    } finally {
      delete platform.capture;
      location.hash = '';
    }
  });

  it('나눠 읽은 회차를 합쳐 비교하고, 덜 읽은 회차에는 순위가 없다', async () => {
    const send = (p: Omit<Parameters<typeof addRerollRound>[1], 'source'>) =>
      addRerollRound(deps(), { source: 'capture', ...p }, null);
    const { rerollId } = await send({
      round: 4,
      complete: false,
      factors: [{ name: '스피드', stars: 3 }],
    });
    // 다 채운 것처럼 보여도 끝까지 읽지 않았으면 순위를 매기지 않는다
    await send({
      rerollId,
      round: 0,
      complete: false,
      factors: [
        { name: '스피드', stars: 3 },
        { name: '중거리', stars: 3 },
      ],
    });
    await send({ rerollId, round: 4, complete: true, factors: [{ name: '중거리', stars: 1 }] });
    await waitFor(() => expect(rerolls.value?.[0]?.rounds).toHaveLength(2));
    await waitFor(() => expect(rerolls.value?.[0]?.rounds[1]?.complete).toBe(true));
    await open(`reroll/${rerollId}`);
    expect(bodyRows().map((r) => r.slice(0, 3))).toEqual([
      ['1위', '재획득 4중거리 1/2★스피드 3★중거리 1★전체 2종', '1/2 채움'],
      ['—', '기존 인자덜 읽음스피드 3★중거리 3★전체 2종', '모두 채움'],
    ]);
  });

  it('없는 묶음은 안내를 보인다', async () => {
    await open('reroll/none');
    expect(screen.getByText('재획득 묶음을 찾을 수 없어요')).toBeTruthy();
  });
});
