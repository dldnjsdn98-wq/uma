/** 아키카와 이사장의 우정(B10a): 눌러 본 훈련의 얼굴 → 기록 → 시니어 4월 조건을 채웠는지 */
import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import { withMenuRead, type DirectorGauge, type MenuGains } from '../training/index.ts';
import { directorBond } from './index.ts';

const read = (x: Partial<MenuGains> = {}): MenuGains => ({
  selected: 'speed',
  gains: [10, 0, 5, 0, 0],
  skillPt: 3,
  ...x,
});
const face = (x: Partial<TrainingPartner>): TrainingPartner => ({
  type: 'none',
  bond: null,
  band: null,
  hint: null,
  ...x,
});

describe('눌러 본 훈련의 기록에 이사장의 게이지를 남긴다', () => {
  const note = (before: readonly MenuGains[], ...partners: TrainingPartner[]) =>
    withMenuRead(before, { ...read(), partners });
  const gauge = (r: MenuGains[] | null) => r?.[0]!.director?.at(-1);

  it('이사장으로 알아본 얼굴만 적고, 얼굴 자체는 적지 않는다', () => {
    const first = note([], face({ bond: 90, band: 'orange' }), face({ type: 'speed', bond: 80 }));
    expect(first![0]).toEqual(read());
    const own = note([], face({ npc: 'director', bond: 45, band: 'blue' }));
    expect(own![0]).toEqual(read({ director: [{ bond: 45, band: 'blue' }] }));
  });
  it('다시 눌렀을 때 못 읽었으면 앞의 것을 두고, 새로 읽었으면 바꾼다. 같으면 적을 것이 없다', () => {
    const was = note([], face({ npc: 'director', bond: 45, band: 'blue' }))!;
    expect(note(was, face({ npc: 'director' }))).toBeNull();
    expect(note(was, face({ bond: 90, band: 'orange' }))).toBeNull();
    expect(withMenuRead(was, read())).toBeNull();
    expect(note(was, face({ npc: 'director', bond: 45, band: 'blue' }))).toBeNull();
    const more = note(was, face({ npc: 'director', bond: 61, band: 'green' }));
    expect(gauge(more)).toEqual({ bond: 61, band: 'green' });
    // 한쪽만 읽은 것에 앞의 다른 쪽을 섞지 않는다
    expect(gauge(note(was, face({ npc: 'director', bond: 61 })))).toEqual({ bond: 61, band: null });
  });
  it('이미 적은 기록을 옮겨 적어도 남는다([되돌리기])', () => {
    const director = [
      { bond: 64, band: 'green' },
      { bond: 45, band: 'blue' },
    ] as const;
    const moved = withMenuRead([], read({ director }))!;
    expect(moved[0]!.director).toEqual(director);
    expect(withMenuRead(moved, read({ director: [director[1]] }))).toBeNull();
  });
  it('두 값 사이를 오가며 읽혀도 목록이 늘어나지 않는다', () => {
    let log: MenuGains[] = [];
    for (let i = 0; i < 20; i++)
      log = note(log, face({ npc: 'director', bond: 60 + (i % 3), band: 'green' })) ?? log;
    expect(log[0]!.director!.length).toBeLessThanOrEqual(6);
  });
});

describe('이사장 우정을 채웠는지', () => {
  const at = (...gauges: (DirectorGauge | null)[]) =>
    directorBond(
      Object.fromEntries(
        gauges.map((director, k) => [30 + k, [read(director ? { director: [director] } : {})]]),
      ),
    );
  it.each([
    [{ bond: 60, band: 'green' }, 'met'],
    [{ bond: 58, band: 'green' }, 'met'],
    [{ bond: null, band: 'orange' }, 'met'],
    [{ bond: 100, band: 'max' }, 'met'],
    [{ bond: 59, band: 'blue' }, 'short'],
    [{ bond: 62, band: 'blue' }, 'short'],
    [{ bond: 0, band: null }, 'short'],
    // 색을 못 읽었거나 색과 길이가 어긋나면 말하지 않는다
    [{ bond: 75, band: null }, null],
    [{ bond: 30, band: 'green' }, null],
    [{ bond: 80, band: 'blue' }, null],
    [{ bond: null, band: null }, null],
  ] as [DirectorGauge, string | null][])('%o → %s', (gauge, want) => {
    expect(at(gauge)).toBe(want);
  });
  const blue: DirectorGauge = { bond: 40, band: 'blue' };
  const green: DirectorGauge = { bond: 64, band: 'green' };
  const unsure: DirectorGauge = { bond: 50, band: null };
  it('본 적이 없으면 모른다', () => {
    expect(directorBond({})).toBeNull();
    expect(at(null, null)).toBeNull();
  });
  it('마지막으로 본 것을 쓴다. 게이지는 줄지 않으므로 한 번 채웠으면 그 뒤에 못 읽어도 채운 것이다', () => {
    expect(at(blue, null, green, null)).toBe('met');
    expect(at(green, unsure)).toBe('met');
    expect(at(blue, unsure)).toBeNull();
  });
  it('채운 뒤에 모자라게 읽혔으면 어느 하나를 잘못 읽은 것이라 말하지 않는다', () => {
    expect(at(green, blue)).toBeNull();
  });
});

describe('같은 턴에 여러 훈련을 오가며 본 게이지의 차례', () => {
  type Seen = [selected: 'speed' | 'power', gauge: DirectorGauge | null, gain?: number];
  const blue: DirectorGauge = { bond: 40, band: 'blue' };
  const green: DirectorGauge = { bond: 64, band: 'green' };
  const turn = (...seen: Seen[]) =>
    seen.reduce<MenuGains[]>((reads, [selected, gauge, gain = 10]) => {
      const partners = gauge ? [face({ npc: 'director', ...gauge })] : [];
      const gains = [gain, 0, 5, 0, 0];
      return withMenuRead(reads, { ...read({ selected, gains }), partners }) ?? reads;
    }, []);
  const bond = (...seen: Seen[]) => directorBond({ 40: turn(...seen) });

  it('앞에서 본 훈련의 상승량만 새로 읽어도 모순이 뒤집히지 않는다', () => {
    expect(bond(['speed', green], ['power', blue])).toBeNull();
    expect(bond(['speed', green], ['power', blue], ['speed', null, 12])).toBeNull();
    expect(bond(['speed', green], ['power', blue], ['speed', null, 12], ['power', null, 9])).toBe(
      null,
    );
  });
  it('앞에서 본 훈련의 게이지를 새로 읽어도 앞뒤가 바뀌지 않는다', () => {
    expect(bond(['speed', blue], ['power', green], ['speed', green])).toBe('met');
    expect(bond(['speed', blue], ['power', green], ['speed', blue])).toBeNull();
    expect(bond(['speed', blue], ['power', green], ['speed', null, 12])).toBe('met');
  });
  it('이미 적은 기록을 옮겨 적어도 차례가 남는다([되돌리기])', () => {
    const reads = turn(['speed', green], ['power', blue], ['speed', null, 12]);
    const moved = reads.reduce<MenuGains[]>((all, r) => withMenuRead(all, r) ?? all, []);
    expect(directorBond({ 40: moved })).toBeNull();
    expect(moved.map((r) => [r.selected, r.gains[0]])).toEqual([
      ['power', 10],
      ['speed', 12],
    ]);
  });
});

describe('채운 것으로 본 뒤에 모자라게 읽힌 게이지(모순)', () => {
  type Seen = [turn: number, bond: number | null, band: TrainingPartner['band']];
  /** 그 턴에 스피드 훈련을 차례로 눌러 본 육성 */
  const run = (...seen: Seen[]) => {
    const menus: Record<number, MenuGains[]> = {};
    for (const [turn, bond, band] of seen) {
      const partners = [face({ npc: 'director', bond, band })];
      menus[turn] = withMenuRead(menus[turn] ?? [], { ...read(), partners }) ?? menus[turn]!;
    }
    return directorBond(menus);
  };
  it('같은 턴에 같은 훈련을 다시 읽은 것이어도 모른다고 한다', () => {
    expect(run([40, 64, 'green'], [40, 40, 'blue'])).toBeNull();
  });
  it('그 뒤에 못 읽거나 다시 채운 것으로 읽혀도 계속 모른다', () => {
    expect(run([40, 64, 'green'], [41, 40, 'blue'], [42, 50, null])).toBeNull();
    expect(run([40, 64, 'green'], [40, 40, 'blue'], [40, 50, null])).toBeNull();
    expect(run([40, 64, 'green'], [41, 40, 'blue'], [42, 66, 'green'])).toBeNull();
  });
  it('모자라다가 채운 것은 모순이 아니다', () => {
    expect(run([40, 40, 'blue'], [40, 64, 'green'])).toBe('met');
    expect(run([40, 40, 'blue'], [41, 50, null], [42, 64, 'green'])).toBe('met');
  });
});
