// @vitest-environment jsdom
/** 코스를 못 읽은 뒤의 회복(D307) */
import { signal, type Signal } from '@preact/signals';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/preact';
import type { StaminaForm } from './store.ts';

const fake = vi.hoisted(() => ({
  form: null as unknown,
  loadBase: null as unknown as () => Promise<unknown>,
  loadCourse: null as unknown as (key: string) => Promise<unknown>,
}));
vi.mock('@uma/runtime', async (original) => ({
  ...(await original<object>()),
  persisted: () => ({
    get value() {
      return (fake.form as { value: unknown }).value;
    },
    get loaded() {
      return (fake.form as { loaded: unknown }).loaded;
    },
    update: async (fn: (f: unknown) => unknown) => {
      const { value } = fake.form as { value: { value: unknown } };
      value.value = fn(value.value);
    },
  }),
}));
vi.mock('@uma/feature-goal/selectors', () => ({ activeGoalProfile: { value: null } }));
vi.mock('./data.ts', () => ({
  loadBase: () => fake.loadBase(),
  loadCourse: (key: string) => fake.loadCourse(key),
}));
vi.mock('./useGoalFill.ts', () => ({ useGoalFill: () => () => Promise.resolve() }));
vi.mock('./InputPanels.tsx', () => ({
  AdjustPanel: () => null,
  BuildPanel: () => null,
  CoursePanel: () => null,
  EffectsPanel: () => null,
  RandomPanel: () => null,
}));
vi.mock('./ResultPanel.tsx', () => ({ ResultPanel: () => <p>결과</p>, VerdictBar: () => null }));

import StaminaPage from './StaminaPage.tsx';
import { m } from './messages.ts';
import { DEFAULT_FORM } from './store.ts';

const base = { courses: { items: [{ courseKey: DEFAULT_FORM.courseKey }] }, competitions: [] };
const course = {
  courseKey: DEFAULT_FORM.courseKey,
  length: 2400,
  terrain: 1,
  slopes: [],
  corners: [],
  straights: [],
  phases: [],
  statThresholds: [],
};
let value: Signal<StaminaForm>;
let loaded: Signal<boolean>;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

beforeEach(() => {
  value = signal(DEFAULT_FORM);
  loaded = signal(false);
  fake.form = { value, loaded };
  fake.loadBase = () => Promise.resolve(base);
  fake.loadCourse = (key) =>
    key === course.courseKey ? Promise.resolve(course) : Promise.reject(new Error(key));
});
afterEach(cleanup);
const read = (courseKey: string) => {
  value.value = { ...DEFAULT_FORM, courseKey };
  loaded.value = true;
};

it('기본 데이터보다 늦게 읽은 저장값의 코스가 사라졌으면 기본 코스로 돌린다', async () => {
  render(<StaminaPage />);
  await settle();
  // 저장소가 값과 읽음 표시를 따로 알려도 돌린다
  await act(async () => void (value.value = { ...DEFAULT_FORM, courseKey: 'gone' }));
  await act(async () => void (loaded.value = true));
  await settle();
  expect(value.value.courseKey).toBe(DEFAULT_FORM.courseKey);
  expect(screen.getByText('결과')).toBeTruthy();
});

it('사라진 코스를 먼저 읽다 실패해도 기본 코스로 돌린 뒤에는 결과가 나온다', async () => {
  let done = (_: unknown) => {};
  fake.loadBase = () => new Promise((r) => (done = r));
  read('gone');
  render(<StaminaPage />);
  await settle();
  await act(async () => done(base));
  await settle();
  expect(value.value.courseKey).toBe(DEFAULT_FORM.courseKey);
  expect(screen.queryByText(m.loadFailed)).toBeNull();
  expect(screen.getByText('결과')).toBeTruthy();
});

it('기본 데이터를 못 읽었으면 코스를 읽었어도 오류와 [다시 시도]를 보인다', async () => {
  fake.loadBase = () => Promise.reject(new Error('base'));
  read(DEFAULT_FORM.courseKey);
  render(<StaminaPage />);
  await settle();
  expect(screen.getByText(m.loadFailed)).toBeTruthy();
  fake.loadBase = () => Promise.resolve(base);
  await act(async () => screen.getByRole('button', { name: m.retry }).click());
  await settle();
  expect(screen.getByText('결과')).toBeTruthy();
});
