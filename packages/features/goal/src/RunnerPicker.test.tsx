// @vitest-environment jsdom
/** 창을 연 채로 보유·날짜·일정 보정이 바뀌면 목록에 바로 나온다(D259) */
import { signal, type Signal } from '@preact/signals';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/preact';

const fake = vi.hoisted(() => ({ value: {} as Record<string, { value: unknown }> }));
vi.mock('@uma/runtime', async (original) => ({
  ...(await original<object>()),
  get todayKst() {
    return fake.value.today;
  },
}));
vi.mock('@uma/feature-shell/selectors', () => ({
  includeUnreleased: { value: false },
  get krCalibration() {
    return fake.value.calibration;
  },
}));
vi.mock('@uma/feature-collection/selectors', () => ({
  cardAliases: () => [],
  ownership: {
    ready: { value: true },
    hasCard: (id: string) => (fake.value.cards!.value as Set<string>).has(id),
    all: () => ({ cards: fake.value.cards!.value, ssr: new Map() }),
  },
  // 2번은 1월 2일에 나오고, 3번은 보정하면 나온다
  listedCards: (catalog: { cards: { id: string }[] }, { today }: { today: string }) =>
    catalog.cards.filter(
      (c) =>
        c.id === '1' ||
        (c.id === '2' && today >= '2026-01-02') ||
        (c.id === '3' && fake.value.calibration!.value != null),
    ),
}));
vi.mock('./data.ts', () => {
  const card = (id: string) => ({
    id,
    nameJa: '',
    titleJa: '',
    display: { label: `카드${id}` },
    aptitudes: { turf: 7, dirt: 7, short: 7, mile: 7, middle: 7, long: 7, escape: 7, leader: 7 },
  });
  const cards = ['1', '2', '3'].map(card);
  const catalog = { cards, card: (id: string) => cards.find((c) => c.id === id) };
  return { data: () => ({ catalog: () => Promise.resolve(catalog) }) };
});
vi.mock('@uma/domain/goal', () => ({
  suggestRunners: (cards: { id: string }[]) =>
    cards.map((c) => ({
      cardId: c.id,
      grades: { ground: 7, distance: 7, style: 7 },
      starsNeeded: 0,
      guideRunner: false,
    })),
}));

import { RunnerPicker } from './RunnerPicker.tsx';

let cards: Signal<Set<string>>;
let today: Signal<string>;
let calibration: Signal<object | null>;
const fit = { ground: 1, distance: 2000, pace: '2', guideRunnerIds: [] } as const;

beforeEach(async () => {
  cards = signal(new Set<string>());
  today = signal('2026-01-01');
  calibration = signal(null);
  fake.value = { cards, today, calibration };
  await act(async () => {
    render(<RunnerPicker value={null} onChange={() => {}} fit={fit} />);
  });
});
afterEach(cleanup);

/** 검색 칸을 열어 나온 목록 */
const options = async () => {
  const input = screen.getByRole('combobox');
  await act(async () => input.focus());
  const text = screen.queryAllByRole('option').map((o) => o.textContent);
  await act(async () => input.blur());
  return text.join();
};

it('보유를 바꾸면 보유 표시와 추천이 바뀐다', async () => {
  expect(screen.queryByTestId('runner-suggestion')).toBeNull();
  expect(await options()).toContain('미보유');
  await act(async () => void (cards.value = new Set(['1'])));
  expect(screen.getByTestId('runner-suggestion').textContent).toContain('카드1');
  expect(await options()).not.toContain('미보유');
});

it('날짜가 바뀌거나 일정 보정을 늦게 읽으면 새로 나온 카드가 보인다', async () => {
  expect(await options()).not.toContain('카드2');
  await act(async () => void (today.value = '2026-01-02'));
  expect(await options()).toContain('카드2');
  expect(await options()).not.toContain('카드3');
  await act(async () => void (calibration.value = {}));
  expect(await options()).toContain('카드3');
});
