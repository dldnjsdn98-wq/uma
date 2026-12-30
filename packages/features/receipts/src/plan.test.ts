import { describe, expect, it } from 'vitest';
import { m } from './messages.ts';
import { planOf } from './plan.ts';
import type { Crop, Entry, StitchSummary, Work } from './store.ts';

const FULL: Crop = { top: 0, bottom: 0, left: 0, right: 0 };
const entry = (i: number, over: Partial<Entry> = {}): Entry => ({
  mediaId: `m${i}`,
  name: '',
  width: 1080,
  height: 2340,
  crop: FULL,
  skip: false,
  ...over,
});
const result: StitchSummary = {
  mediaId: 'out',
  order: ['m1', 'm0'],
  cuts: [100],
  manual: [false],
  duplicates: ['m2'],
  width: 1080,
  height: 4000,
  resultCrop: FULL,
  preserve: true,
};
const work = (n: number, over: Partial<Work> = {}): Work => ({
  createdAt: '',
  updatedAt: '',
  link: null,
  entries: Array.from({ length: n }, (_, i) => entry(i)),
  mode: 'auto',
  cuts: [],
  result: null,
  ...over,
});
const plan = (w: Work, over: { failed?: boolean; factorsReady?: boolean } = {}) =>
  planOf({ work: w, failed: false, factorsReady: true, ...over });

describe('화면이 권하는 다음 일', () => {
  it('사진이 두 장이 될 때까지는 사진 추가', () => {
    expect(plan(work(0))).toEqual({ title: m.now.empty, primary: 'add' });
    expect(plan(work(1))).toEqual({ title: m.now.one, primary: 'add' });
  });

  it('두 장 이상이면 합치기, 실패했으면 제목이 달라진다', () => {
    expect(plan(work(3))).toEqual({ title: m.now.ready(3), primary: 'merge' });
    expect(plan(work(3), { failed: true })).toEqual({ title: m.now.failed, primary: 'merge' });
  });

  it('합칠 수 없으면 까닭을 제목으로 말하고 버튼을 막는다', () => {
    const skipped = work(2, { mode: 'manual', entries: [entry(0), entry(1, { skip: true })] });
    expect(plan(skipped)).toMatchObject({ title: m.now.skipped, blocked: true });
    const small = work(2, {
      entries: [entry(0), entry(1, { crop: { ...FULL, top: 60, bottom: 40 } })],
    });
    expect(plan(small)).toMatchObject({ title: m.now.small, blocked: true });
  });

  it('합친 뒤에는 합성에 쓴 장수를 말하고, 보낼 곳을 고른다', () => {
    const done = work(3, { result });
    expect(plan(done)).toEqual({ title: m.now.done(2), primary: 'factors' });
    expect(plan(done, { factorsReady: false }).primary).toBe('save');
    expect(plan({ ...done, link: { returnTo: '/screens' } }).primary).toBe('send');
  });
});
