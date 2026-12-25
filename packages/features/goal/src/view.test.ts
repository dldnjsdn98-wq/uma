import { describe, expect, it } from 'vitest';
import type { GoalProfile } from '@uma/schema/goal';
import { courseRail, shownRanks, type SkillRow } from './view.ts';

const row = (id: string, rank: number | null, localized: boolean, grade = 'core'): SkillRow =>
  ({
    v: { skillId: id, rank, grade },
    entry: { localized },
    name: id,
    searchKey: id,
  }) as unknown as SkillRow;

describe('shownRanks(화면 순위)', () => {
  it('한국 미출시 스킬을 빼고 1부터 이어 매긴다(3위가 빠지지 않음)', () => {
    const rows = [row('a', 1, true), row('b', 2, true), row('c', 3, false), row('d', 4, true)];
    const r = shownRanks(rows);
    expect([r.get('a'), r.get('b'), r.get('d')]).toEqual([1, 2, 3]);
    expect(r.has('c')).toBe(false);
  });

  it('필수는 미출시여도 번호를 받고, 순위 없는 스킬은 번호가 없다', () => {
    const rows = [row('x', 2, false, 'required'), row('y', 1, true), row('z', null, true)];
    const r = shownRanks(rows);
    expect(r.get('y')).toBe(1);
    expect(r.get('x')).toBe(2);
    expect(r.has('z')).toBe(false);
  });
});

describe('courseRail(코스 레일)', () => {
  const profile = {
    course: {
      straights: [{ start: 0, end: 300 }],
      corners: [{ start: 300, end: 500, number: 3 }],
      uphills: [{ start: 1200, end: 1300 }],
      downhills: [{ start: 600, end: 900 }],
      spurtStart: 1400,
    },
    recovery: { conserveWindow: { start: 917, end: 1375 } },
  } as unknown as GoalProfile;

  it('오르막·내리막은 깃발이 아니라 구간 띠, 코너는 좁은 칸용 짧은 글자', () => {
    const r = courseRail(profile);
    expect(r.slopes).toEqual([
      { from: 600, to: 900, kind: 'downhill' },
      { from: 1200, to: 1300, kind: 'uphill' },
    ]);
    expect(r.markers.map((x) => x.at)).toEqual([917, 1400]);
    // 폰 폭에서도 종반 깃발에 밀려 숨지 않게 짧은 글자를 쓴다
    expect(r.markers[0]!.label).toBe('온존');
    expect(r.segments.find((s) => s.kind === 'corner')).toMatchObject({
      label: '3코너',
      short: '3',
    });
  });
});
