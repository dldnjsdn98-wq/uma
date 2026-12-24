// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RunnersData } from '../data.ts';
import { newRunner } from '../model.ts';
import type { PhotoRead } from '../recognize/photo.ts';
import type { Runner } from '../store.ts';
import { PhotoField } from './PhotoField.tsx';

const mocks = vi.hoisted(() => ({
  saveRunner: vi.fn<(id: string, fn: (r: Runner) => Runner) => Promise<boolean>>(),
  readFiles: vi.fn<() => Promise<PhotoRead[]>>(),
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
