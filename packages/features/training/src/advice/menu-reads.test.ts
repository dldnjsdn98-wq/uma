/** 섬 특훈 단추의 우정 수를 읽는 중인지(D387) */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrainingMenuRead } from '@uma/domain/training-advice';
import { clearTrainingMenu, menuReads, noteTrainingMenu, specialReading } from './menu-reads.ts';

const read = (friends: number | null, x: Partial<TrainingMenuRead> = {}) =>
  noteTrainingMenu(
    {
      selected: 'wit',
      gains: [0, 0, 0, 0, 9],
      skillPt: 5,
      failRate: 0,
      islandSpecial: { state: 'ready', friends, hint: true },
      ...x,
    },
    13,
  );

describe('섬 특훈의 우정 수', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    clearTrainingMenu();
    vi.useRealTimers();
  });
  it('못 읽은 동안은 읽는 중이고, 읽으면 바로 끝난다', () => {
    expect(specialReading.value).toBe(false);
    read(null);
    expect(specialReading.value).toBe(true);
    read(0);
    expect(specialReading.value).toBe(false);
  });
  it('끝내 못 읽으면 4초 뒤에 끝난다. 같은 턴에 다른 훈련을 눌러도 다시 기다리지 않고, 다음에 다시 열면 기다린다', () => {
    read(null);
    vi.advanceTimersByTime(3900);
    expect(specialReading.value).toBe(true);
    vi.advanceTimersByTime(200);
    expect(specialReading.value).toBe(false);
    read(null, { selected: 'guts' });
    expect(specialReading.value).toBe(false);
    clearTrainingMenu();
    read(null);
    expect(specialReading.value).toBe(true);
  });
  it('특훈권이 없으면 기다릴 것이 없다', () => {
    read(null, { islandSpecial: { state: 'none', friends: null, hint: null } });
    expect(specialReading.value).toBe(false);
  });
});

describe('같은 훈련을 다시 받을 때 덱에 없는 얼굴(B10a)', () => {
  type Face = NonNullable<TrainingMenuRead['partners']>[number];
  const none = (x: Partial<Face>): Face => ({
    type: 'none',
    bond: null,
    band: null,
    hint: null,
    ...x,
  });
  const director = (x: Partial<Face> = {}) => none({ npc: 'director', ...x });
  const faces = (...partners: Face[]) =>
    noteTrainingMenu(
      { selected: 'speed', gains: [9, 0, 0, 0, 0], skillPt: 2, failRate: 0, partners },
      50,
    );
  const now = () => menuReads.value.find((r) => r.selected === 'speed')!.partners;
  afterEach(() => clearTrainingMenu());

  it('이사장을 다시 받아도 이사장이고, 못 읽은 칸은 앞의 값을 잇는다', () => {
    faces(director({ bond: 62, band: 'green', hint: false, friendship: true }));
    faces(director());
    expect(now()).toEqual([director({ bond: 62, band: 'green', hint: false, friendship: true })]);
  });
  it('다른 인물로 바뀌었으면 게이지·색·테두리를 잇지 않는다', () => {
    faces(director({ bond: 62, band: 'green', friendship: true }));
    faces(none({ friendship: false }));
    expect(now()).toEqual([none({ friendship: false })]);
    faces(director());
    expect(now()).toEqual([director()]);
    // 빈 게이지의 이사장에 앞 인물의 색이 붙지 않는다
    faces(none({ bond: 20, band: 'blue' }));
    faces(director({ bond: 0 }));
    expect(now()).toEqual([director({ bond: 0 })]);
  });
  it('덱의 서포트는 옆의 인물이 바뀌어도 그대로 잇는다', () => {
    const own = none({ type: 'speed', bond: 81, band: 'orange', friendship: true });
    faces(own, director({ bond: 30, band: 'blue' }));
    faces(none({ type: 'speed', friendship: false }), none({}));
    expect(now()).toEqual([own, none({})]);
  });
});
