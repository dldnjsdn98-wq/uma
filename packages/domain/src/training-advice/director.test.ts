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
  const gauge = (r: MenuGains[] | null) => r?.[0]!.director;

  it('이사장으로 알아본 얼굴만 적고, 얼굴 자체는 적지 않는다', () => {
    const first = note([], face({ bond: 90, band: 'orange' }), face({ type: 'speed', bond: 80 }));
    expect(first![0]).toEqual(read());
    const own = note([], face({ npc: 'director', bond: 45, band: 'blue' }));
    expect(own![0]).toEqual(read({ director: { bond: 45, band: 'blue' } }));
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
    const director = { bond: 45, band: 'blue' } as const;
    expect(gauge(withMenuRead([], read({ director })))).toEqual(director);
  });
});

describe('이사장 우정을 채웠는지', () => {
  const at = (...gauges: (DirectorGauge | null)[]) =>
    directorBond(
      Object.fromEntries(
        gauges.map((director, k) => [30 + k, [read(director ? { director } : {})]]),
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
