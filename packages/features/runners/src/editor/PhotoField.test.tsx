// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '@uma/ui';
import type { RunnersData } from '../data.ts';
import { newRunner } from '../model.ts';
import type { PhotoRead } from '../recognize/photo.ts';
import type { Runner } from '../store.ts';
import { PhotoField, type Found } from './PhotoField.tsx';

const mocks = vi.hoisted(() => ({
  saveRunner: vi.fn<(id: string, fn: (r: Runner) => Runner) => Promise<boolean>>(),
  readFiles: vi.fn<() => Promise<PhotoRead[]>>(),
  onNew: vi.fn<(found: Found) => void>(),
}));
vi.mock('../actions.ts', () => ({ saveRunner: mocks.saveRunner }));
vi.mock('../recognize/read-files.ts', () => ({ readFiles: mocks.readFiles }));
vi.mock('@uma/feature-collection/selectors', () => ({ listedCards: () => [] }));
vi.mock('@uma/runtime', () => ({
  todayKst: { value: '2026-12-24' },
  usePlatform: () => ({ files: { open: () => Promise.resolve([new File([], 'a.png')]) } }),
}));

const data = {
  catalog: {
    card: (id: string) => ({ display: { title: `[${id}]`, name: '가' }, skills: { unique: [] } }),
  },
  index: { byId: () => undefined },
} as unknown as RunnersData;

/** 직접 넣은 근성 800과, 전에 읽고 확인하지 않은 스피드·적성·스킬이 있는 주자 */
const before: Runner = {
  ...newRunner('r', '주자', { id: '1', uniqueId: null }),
  stats: { speed: 900, stamina: null, power: null, guts: 800, wit: null },
  aptitudes: { dirt: 3 },
  skillIds: ['7', '8'],
  review: ['stat:speed', 'apt:dirt', 'skill:8'],
};
const photo: PhotoRead = {
  tab: 'skill',
  stats: { speed: null, stamina: 700, power: null, guts: 1269, wit: null },
  aptitudes: { turf: 8 },
  skills: { exact: ['9'], guess: [], unknown: [] },
  cardIds: ['2'],
};

let runner: Runner;
let refresh: () => void;
let pickCard: (id: string) => void;
function Harness() {
  const [, tick] = useState(0);
  refresh = () => tick((n) => n + 1);
  pickCard = (cardId) => {
    runner = { ...runner, cardId };
    refresh();
  };
  return (
    <PhotoField
      runner={runner}
      edit={(fn) => {
        runner = fn(runner);
        refresh();
      }}
      withCard={(r, cardId) => ({ ...r, cardId })}
      onNew={mocks.onNew}
      data={data}
      names={(id) => id}
    />
  );
}

const button = (name: string) => screen.getByRole('button', { name });
/** 사진을 읽혀 물을 때까지 기다린다 */
async function readPhoto() {
  render(<Harness />);
  fireEvent.click(button('사진에서 읽기'));
  await waitFor(() => button('값만 넣기'));
  expect(mocks.saveRunner).not.toHaveBeenCalled();
}
/** 밀린 효과와 저장이 모두 끝나게 한다 */
const settle = () => new Promise((done) => setTimeout(done, 50));

beforeEach(() => {
  runner = before;
  mocks.readFiles.mockResolvedValue([photo]);
  mocks.saveRunner.mockReset().mockImplementation((_, fn) => {
    runner = fn(runner);
    refresh();
    return Promise.resolve(true);
  });
});
afterEach(cleanup);

/** 전에 읽고 확인하지 않은 값은 비고, 직접 넣은 값은 남고, 새 사진의 값이 들어간 주자 */
const changed = {
  cardId: '2',
  stats: { speed: null, stamina: 700, power: null, guts: 800, wit: null },
  aptitudes: { turf: 8 },
  skillIds: ['7', '9'],
  review: ['stat:stamina', 'apt:turf', 'skill:9'],
};

it('[바꾸기]는 확인하지 않은 이전 값을 비우고 사진 값을 넣는다. 직접 넣은 값은 둔다', async () => {
  await readPhoto();
  fireEvent.click(button('[2] 가 바꾸기'));
  await settle();
  expect(mocks.saveRunner).toHaveBeenCalledOnce();
  expect(runner).toMatchObject(changed);
  expect(screen.queryByTestId('runner-card-offer')).toBeNull();
});

it('[값만 넣기]는 카드와 이전 값을 두고 사진 값을 더한다', async () => {
  await readPhoto();
  fireEvent.click(button('값만 넣기'));
  await settle();
  expect(runner).toMatchObject({
    cardId: '1',
    stats: { speed: 900, stamina: 700, guts: 800 },
    aptitudes: { dirt: 3, turf: 8 },
    skillIds: ['7', '8', '9'],
  });
});

it('묻는 동안 사진의 카드를 직접 고르면 [바꾸기]처럼 한 번 넣는다', async () => {
  await readPhoto();
  pickCard('2');
  await settle();
  expect(mocks.saveRunner).toHaveBeenCalledOnce();
  expect(runner).toMatchObject(changed);
});

it('직접 고른 뒤 저장이 실패하면 되풀이하지 않고, 다시 누르면 넣는다', async () => {
  mocks.saveRunner.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
  await readPhoto();
  pickCard('2');
  await settle();
  expect(mocks.saveRunner).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: /바꾸기$/ })).toBeNull();
  // 다시 눌러 또 실패해도 단추가 남는다
  fireEvent.click(button('값만 넣기'));
  await settle();
  expect(mocks.saveRunner).toHaveBeenCalledTimes(2);
  fireEvent.click(button('값만 넣기'));
  await settle();
  expect(runner).toMatchObject(changed);
  expect(screen.queryByTestId('runner-card-offer')).toBeNull();
});

it('[바꾸기]의 저장이 실패하면 아무것도 바뀌지 않고 다시 누를 수 있다', async () => {
  mocks.saveRunner.mockResolvedValueOnce(false);
  await readPhoto();
  fireEvent.click(button('[2] 가 바꾸기'));
  await settle();
  expect(runner).toBe(before);
  fireEvent.click(button('[2] 가 바꾸기'));
  await settle();
  expect(runner).toMatchObject(changed);
});

describe('이어서 읽기', () => {
  const X: PhotoRead = {
    ...photo,
    stats: { speed: 1400, stamina: 700, power: 1200, guts: null, wit: null },
    cardIds: ['2'],
  };
  const Y: PhotoRead = {
    ...photo,
    stats: { speed: 1100, stamina: 900, power: 1300, guts: null, wit: null },
    aptitudes: { dirt: 7 },
    skills: { exact: ['10'], guess: [], unknown: [] },
    cardIds: ['3'],
  };
  const said = () => toast.visible.value.map((t) => t.message);
  beforeEach(() => {
    runner = newRunner('r', '주자', null);
    toast.clear();
  });
  async function readNext(...photos: PhotoRead[]) {
    mocks.readFiles.mockResolvedValueOnce(photos);
    fireEvent.click(button('사진에서 읽기'));
    await settle();
  }

  it('카드를 안 고른 주자에 다른 우마무스메의 사진을 이어 읽으면 앞의 확인 안 한 값을 비운다', async () => {
    render(<Harness />);
    await readNext(X);
    expect(runner).toMatchObject({ skillIds: ['9'], aptitudes: { turf: 8 } });
    // 스탯이 없어도 후보로 가른다
    await readNext({ ...Y, stats: { ...before.stats, speed: null, guts: null } });
    expect(runner).toMatchObject({ skillIds: ['10'], aptitudes: { dirt: 7 } });
    expect(runner.stats.speed).toBeNull();
  });

  it('서랍을 닫았다 열어도, 같은 카드의 다른 주자여도 스탯으로 가른다', async () => {
    render(<Harness />);
    await readNext(X);
    cleanup();
    render(<Harness />);
    await readNext({ ...Y, cardIds: [] });
    expect(runner).toMatchObject({ skillIds: ['10'], stats: { speed: 1100, stamina: 900 } });
    runner = { ...runner, cardId: '3' };
    refresh();
    await readNext({ ...X, cardIds: ['3'] });
    expect(runner).toMatchObject({ skillIds: ['9'], stats: { speed: 1400, stamina: 700 } });
  });

  it('같은 주자의 다음 장은 이어 붙이고, 직접 넣었거나 확인한 값은 남긴다', async () => {
    runner = { ...runner, skillIds: ['5'], stats: { ...runner.stats, guts: 800 } };
    render(<Harness />);
    await readNext(X);
    await readNext({ ...X, cardIds: [], skills: Y.skills });
    expect(runner.skillIds).toEqual(['5', '9', '10']);
    await readNext(Y);
    expect(runner.skillIds).toEqual(['5', '10']);
    expect(runner.stats).toMatchObject({ speed: 1100, guts: 800 });
  });

  it('다시 읽어 바뀐 값도 센다. 그대로면 새 값이 없다고 알린다', async () => {
    render(<Harness />);
    await readNext(X);
    await readNext({ ...X, stats: { ...X.stats, speed: 1408 }, aptitudes: { turf: 7 } });
    expect(runner).toMatchObject({ stats: { speed: 1408 }, aptitudes: { turf: 7 } });
    expect(said()).toEqual([
      '값 5개를 읽었어요. 맞는지 확인해 주세요',
      '값 2개를 읽었어요. 맞는지 확인해 주세요',
    ]);
    await readNext({ ...X, stats: { ...X.stats, speed: 1408 }, aptitudes: { turf: 7 } });
    expect(said().at(-1)).toBe('새로 읽은 값이 없어요');
  });

  it('[값만 넣기]로 넣은 뒤 고른 카드의 다음 장을 읽으면 이어 붙인다(D281)', async () => {
    // 앞서 카드 없이 읽은 것이 있어도, [값만 넣기]를 고른 값은 지금 카드의 것으로 본다
    for (const first of [[], [{ ...X, cardIds: ['7'] }]]) {
      runner = newRunner('r', '주자', null);
      render(<Harness />);
      if (first.length > 0) await readNext(...first);
      pickCard('1');
      await readNext({ ...X, cardIds: ['2'] });
      fireEvent.click(button('값만 넣기'));
      await settle();
      await readNext({ ...X, cardIds: ['1'], skills: Y.skills });
      expect(runner).toMatchObject({ cardId: '1', skillIds: ['9', '10'], stats: X.stats });
      cleanup();
    }
  });

  it('섞인 사진은 아무것도 넣지 않는다', async () => {
    render(<Harness />);
    await readNext(X, { ...Y, cardIds: ['2'] });
    expect(mocks.saveRunner).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('사진이 섞여');
  });
});

describe('확인한 값이 있는 주자에 이어 읽기(D351)', () => {
  const STATS = { speed: 1400, stamina: 700, power: 1200, guts: 900, wit: 1000 };
  /** 모두 확인한 주자 */
  const confirmed: Runner = {
    ...newRunner('r', '주자', { id: '1', uniqueId: null }),
    stats: STATS,
    aptitudes: { turf: 8 },
    skillIds: ['7', '8'],
  };
  const NONE = { speed: null, stamina: null, power: null, guts: null, wit: null };
  const next = (patch: Partial<PhotoRead>): PhotoRead => ({
    tab: 'skill',
    stats: STATS,
    aptitudes: { turf: 8 },
    skills: { exact: ['8', '9'], guess: [], unknown: [] },
    cardIds: ['1'],
    ...patch,
  });
  /** 같은 우마무스메의 다른 주자 */
  const OTHER = { speed: 1412, stamina: 1105, power: 980, guts: 900, wit: 1000 };

  async function readNext(from: Runner, read: PhotoRead) {
    runner = from;
    mocks.readFiles.mockResolvedValueOnce([read]);
    render(<Harness />);
    fireEvent.click(button('사진에서 읽기'));
    await settle();
  }

  it.each([
    ['같은 카드', confirmed, ['1']],
    ['이름을 못 읽음', confirmed, []],
    ['카드를 안 고름', { ...confirmed, cardId: null }, ['1']],
    ['다른 카드', confirmed, ['2']],
  ])('다른 주자의 사진은 고르기 전에 넣지 않는다: %s', async (_, from, cardIds) => {
    await readNext(from, next({ stats: OTHER, cardIds }));
    expect(runner).toBe(from);
    expect(button('새 주자로 추가')).toBeTruthy();
    expect(button('이 주자에 덮어쓰기')).toBeTruthy();
  });

  it.each([
    ['스크롤한 다음 사진', {}],
    ['스탯이 안 보이는 목록 사진', { stats: NONE, aptitudes: {}, cardIds: [] }],
    ['스탯을 일부만 읽음', { stats: { ...NONE, speed: 1400 }, cardIds: [] }],
    ['스탯 하나를 전혀 다르게 읽음', { stats: { ...STATS, stamina: 12 } }],
    ['스탯 둘을 한 자리씩 잘못 읽음', { stats: { ...STATS, speed: 1409, power: 1280 } }],
  ] as [string, Partial<PhotoRead>][])(
    '같은 주자의 사진은 이어 붙이고 확인한 값은 둔다: %s',
    async (_, patch) => {
      await readNext(confirmed, next(patch));
      expect(runner).toMatchObject({ stats: STATS, skillIds: ['7', '8', '9'], cardId: '1' });
      expect(runner.review).toEqual(['skill:9']);
    },
  );

  it('같은 주자의 다른 탭 사진은 스킬을 바꾸지 않는다', async () => {
    await readNext(
      confirmed,
      next({ tab: 'other', skills: { exact: [], guess: [], unknown: [] } }),
    );
    expect(runner).toEqual(confirmed);
    expect(screen.queryByRole('button', { name: '새 주자로 추가' })).toBeNull();
  });

  it('[새 주자로 추가]는 이 주자를 두고 읽은 값을 넘긴다', async () => {
    await readNext(confirmed, next({ stats: OTHER }));
    fireEvent.click(button('새 주자로 추가'));
    expect(runner).toBe(confirmed);
    expect(mocks.onNew.mock.lastCall![0].values).toMatchObject({
      stats: OTHER,
      skills: { exact: ['8', '9'] },
    });
  });

  it('[이 주자에 덮어쓰기]는 앞의 값을 남기지 않고, 되돌릴 수 있다', async () => {
    toast.clear();
    const read = next({ stats: { ...OTHER, wit: null }, aptitudes: { dirt: 7 }, cardIds: ['2'] });
    await readNext(confirmed, read);
    fireEvent.click(button('이 주자에 덮어쓰기'));
    await settle();
    expect(runner).toMatchObject({
      cardId: '1',
      stats: { ...OTHER, wit: null },
      aptitudes: { dirt: 7 },
      skillIds: ['8', '9'],
    });
    expect(runner.review).toHaveLength(7);
    // 우마무스메는 바꾸지 않고 제안만 한다
    expect(button('[2] 가 바꾸기')).toBeTruthy();
    toast.visible.value.at(-1)!.action!.onClick();
    await settle();
    expect(runner).toEqual(confirmed);
  });

  /** 드로어를 연 채로 다음 사진을 이어 읽는다 */
  async function readMore(read: PhotoRead) {
    mocks.readFiles.mockResolvedValueOnce([read]);
    fireEvent.click(button('사진에서 읽기'));
    await settle();
  }
  const skills = (...exact: string[]) => ({ skills: { exact, guess: [], unknown: [] } });
  /** 첫 장을 읽은 뒤 다른 우마무스메의 사진으로 덮어쓴다. 되돌리는 함수를 준다 */
  async function overwrite(from = confirmed) {
    toast.clear();
    await readNext(from, next(skills('9')));
    await readMore(next({ stats: OTHER, cardIds: ['2'], ...skills('11') }));
    fireEvent.click(button('이 주자에 덮어쓰기'));
    await settle();
    return toast.visible.value.at(-1)!.action!.onClick;
  }

  it('덮어쓰기를 되돌린 뒤 같은 주자의 다음 장을 읽으면 첫 장의 확인 안 한 스킬이 남는다(D413)', async () => {
    const undo = await overwrite();
    undo();
    await settle();
    expect(runner).toMatchObject({ skillIds: ['7', '8', '9'], review: ['skill:9'] });
    await readMore(next(skills('10')));
    expect(runner).toMatchObject({
      skillIds: ['7', '8', '9', '10'],
      review: ['skill:9', 'skill:10'],
    });
  });

  it('되돌리기의 저장이 실패하면 덮어쓴 주자의 다음 장을 이어 붙인다(D413)', async () => {
    const undo = await overwrite({ ...confirmed, cardId: null });
    mocks.saveRunner.mockResolvedValueOnce(false);
    undo();
    await settle();
    await readMore(next({ stats: OTHER, cardIds: ['2'], ...skills('12') }));
    expect(runner.skillIds).toEqual(['11', '12']);
  });

  it('덮어쓰기의 저장이 실패하면 그대로 두고 다시 누를 수 있다', async () => {
    await readNext(confirmed, next({ stats: OTHER }));
    mocks.saveRunner.mockResolvedValueOnce(false);
    fireEvent.click(button('이 주자에 덮어쓰기'));
    await settle();
    expect(runner).toBe(confirmed);
    expect(button('이 주자에 덮어쓰기')).toBeTruthy();
  });

  it('묻는 동안 사진의 카드를 직접 골라도 섞어 넣지 않는다', async () => {
    await readNext(confirmed, next({ stats: OTHER, cardIds: ['2'] }));
    pickCard('2');
    await settle();
    expect(mocks.saveRunner).not.toHaveBeenCalled();
    expect(button('이 주자에 덮어쓰기')).toBeTruthy();
  });
});
