/** 계승 인자 선택(TRN-16): 두 후보를 견주는 순서와, 권하지 않는 때 */
import { describe, expect, it } from 'vitest';
import type { SkillGrade } from '@uma/schema/goal';
import type { BudgetSkills } from '../budget/index.ts';
import { compareOffers, type InheritInput, type InheritOffer } from './index.ts';

const offer = (x: Partial<InheritOffer> = {}): InheritOffer => ({
  stats: {},
  aptitudes: [],
  hints: [],
  unread: false,
  ...x,
});
const hints = (...rows: (string | [string, number | null])[]) =>
  rows.map((r) =>
    typeof r === 'string' ? { skillId: r, levels: 1 } : { skillId: r[0], levels: r[1] },
  );
const GRADES: Record<string, SkillGrade> = { r: 'required', g: 'core', k: 'core', n: 'nice' };
/** r = 필수, g = 공략에 있는 핵심, k = 핵심, n = 있으면 좋음 */
const input = (x: Partial<InheritInput> = {}): InheritInput => ({
  state: { hints: {}, acquired: {} },
  tiers: null,
  aims: ['turf', 'middle', 'betweener'],
  gradeOf: (id) => GRADES[id[0]!] ?? null,
  guided: (id) => id.startsWith('g'),
  gaps: [{ stat: 'speed', value: 1000, target: 1010, gap: 10, coming: 0 }],
  ...x,
});
const held = (id: string, hintLv: number) => ({
  state: { hints: { [id]: { skillId: id, hintLv } }, acquired: {} } as never,
});
const run = (a: Partial<InheritOffer>, b: Partial<InheritOffer>, x?: Partial<InheritInput>) =>
  compareOffers(input(x), [offer(a), offer(b)]);
/** 고른 후보와 이유의 기준. 고르지 않으면 까닭 */
const brief = (...args: Parameters<typeof run>) => {
  const { pick, reason, why } = run(...args);
  return pick == null ? why : [pick, reason!.point];
};
/** 자리를 바꿔도 같은 후보를 고른다 */
const both = (a: Partial<InheritOffer>, b: Partial<InheritOffer>, x?: Partial<InheritInput>) => {
  const [one, two] = [brief(a, b, x), brief(b, a, x)];
  if (Array.isArray(one) && Array.isArray(two)) expect(two).toEqual([1 - Number(one[0]), one[1]]);
  else expect(two).toBe(one);
  return one;
};
const up = (key: 'turf' | 'dirt' | 'middle', n = 1) => ({ aptitudes: [{ key, up: n }] });

describe('본육성', () => {
  it('목표 적성 → 필수·공략 → 핵심 → 힌트 Lv → 모자란 스탯 순이고, 앞에서 갈리면 뒤는 보지 않는다', () => {
    expect(both(up('middle'), { hints: hints('r1', 'r2', 'k1') })).toEqual([0, 'aptitude']);
    expect(both({ hints: hints('r1') }, { hints: hints('k1', 'k2', 'k3') })).toEqual([0, 'key']);
    expect(both({ hints: hints('g1') }, { hints: hints('k1', 'k2') })).toEqual([0, 'key']);
    expect(both({ hints: hints('k1') }, { stats: { speed: 10 } })).toEqual([0, 'core']);
    expect(both({ hints: hints(['k1', 3]) }, { hints: hints('k1') })).toEqual([0, 'level']);
    expect(both({ stats: { speed: 9 } }, { stats: { speed: 3, wit: 50 } })).toEqual([0, 'stat']);
  });
  it('목표에 쓰지 않는 적성과 스킬, 목표를 넘는 스탯은 세지 않는다', () => {
    expect(both(up('dirt', 3), { hints: hints('k1') })).toEqual([1, 'core']);
    expect(both({ hints: hints('n1', 'n2', 'x') }, {})).toBe('same');
    expect(both({ stats: { speed: 30 } }, { stats: { speed: 10 } })).toBe('same');
    // 목표 스탯을 쓸 수 없는데 스탯이 다르면 비슷하다고 하지 않는다
    expect(both({ stats: { speed: 10 } }, {}, { gaps: null })).toBe('no-stat');
    expect(both({ hints: hints('n1') }, {}, { gaps: null })).toBe('same');
  });
  it('적성끼리는 무게를 두지 않는다: 오르는 단계의 합이 같으면 다음 기준이다', () => {
    expect(both(up('middle'), up('turf'))).toBe('same');
    expect(both(up('middle'), { ...up('turf'), hints: hints('k1') })).toEqual([1, 'core']);
    expect(both(up('middle', 2), up('turf'))).toEqual([0, 'aptitude']);
  });
  it('받은 힌트는 새 스킬로 세지 않고, 더 오르는 Lv만 센다. Lv 5와 배운 스킬은 아무것도 세지 않는다', () => {
    const [a, b] = [{ hints: hints(['r1', 2]) }, { hints: hints('k1') }];
    expect(both(a, b)).toEqual([0, 'key']);
    expect(both(a, b, held('r1', 2))).toEqual([1, 'core']);
    expect(both(a, {}, held('r1', 2))).toEqual([0, 'level']);
    expect(run(a, {}, held('r1', 4)).reason).toMatchObject({ point: 'level', by: 1 });
    expect(both(a, {}, held('r1', 5))).toBe('same');
    const learned = { state: { hints: {}, acquired: { r1: { acquired: true } } } as never };
    expect(both(a, {}, learned)).toBe('same');
  });
  it('이유와 나은 점: 다른 후보에 없는 스킬과 더 오르는 적성', () => {
    const { reason, better } = run(
      { ...up('middle'), hints: hints('k1') },
      { hints: hints('k1', 'k2', 'r1'), stats: { speed: 5 } },
    );
    expect(reason).toMatchObject({ point: 'aptitude', by: 1, aptitudes: ['middle'] });
    expect(better[0]).toHaveLength(1);
    expect(better[1]).toMatchObject([
      { point: 'key', skills: ['r1'] },
      { point: 'core', by: 1, skills: ['k2'] },
      { point: 'level', by: 2 },
      { point: 'stat', by: 5 },
    ]);
  });
  it('합이 뒤져도 다른 후보에 없는 것은 나은 점으로 알린다. 못 읽은 줄이 있으면 없다고 하지 않는다', () => {
    const [a, b] = [
      { ...up('middle', 2), hints: hints('r1', 'r2') },
      { ...up('turf'), hints: hints('r3') },
    ];
    expect(run(a, b)).toMatchObject({ pick: 0, reason: { by: 1, aptitudes: ['middle'] } });
    expect(run(a, b).better[1]).toMatchObject([
      { point: 'aptitude', aptitudes: ['turf'] },
      { point: 'key', by: 1, skills: ['r3'] },
    ]);
    expect(run({ ...a, unread: true }, b).better[1]).toEqual([]);
  });
  it('목표가 없으면 권하지 않는다', () => {
    expect(both({ hints: hints('r1') }, {}, { aims: null })).toBe('no-goal');
  });
});

describe('인자작', () => {
  const factor = { factorRun: true };
  it('못 받은 스킬 수 → 힌트 Lv 순이다. 적성·스탯·등급은 보지 않고, 목표가 없어도 견준다', () => {
    expect(
      both({ hints: hints('n1', 'x') }, { ...up('middle'), hints: hints('r1') }, factor),
    ).toEqual([0, 'skill']);
    expect(
      both({ hints: hints(['x', 2]) }, { hints: hints('r1') }, { ...factor, aims: null }),
    ).toEqual([0, 'level']);
    expect(both({ stats: { speed: 9 } }, {}, factor)).toBe('same');
  });
  it('뺀 스킬과 불리한 스킬은 세지 않는다', () => {
    const x = { hints: hints('x') };
    expect(both(x, {}, { ...factor, excluded: new Set(['x']) })).toBe('same');
    const tiers = (name: string, harm: string | null) =>
      ({
        byId: (id: string) => ({ id, name, cost: 100, harm }),
        family: (id: string) => [id],
        lower: () => [],
      }) as BudgetSkills;
    expect(both(x, {}, { ...factor, tiers: tiers('코너 회복×', null) })).toBe('same');
    expect(both(x, {}, { ...factor, tiers: tiers('소심', 'penalty') })).toBe('same');
    // 자료에 없는 스킬도 세지 않는다
    const none = { ...tiers('x', null), byId: () => undefined };
    expect(both(x, {}, { ...factor, tiers: none })).toBe('same');
    expect(both(x, {}, { ...factor, tiers: tiers('추입 주저', 'debuff') })).toEqual([0, 'skill']);
  });
});

describe('못 읽은 것', () => {
  it('못 읽은 줄로 순서가 바뀔 수 있으면 권하지 않는다', () => {
    const better = { hints: hints('r1') };
    expect(both(better, { unread: true })).toBe('unread');
    expect(both({ unread: true }, { unread: true })).toBe('unread');
    // 앞의 기준이 뒤집힐 수 있으면, 읽은 것에서 갈려도 권하지 않는다
    expect(both({ ...up('middle'), unread: true }, up('turf', 2))).toBe('unread');
  });
  it('나은 쪽에만 못 읽은 줄이 있으면 더 나아질 뿐이라 권한다', () => {
    expect(both({ ...up('middle'), unread: true }, better())).toEqual([0, 'aptitude']);
    expect(run({ ...up('middle'), unread: true }, better()).reason).toMatchObject({ more: true });
    // 적성은 같거나 낫고, 필수 스킬이 분명히 많다
    expect(both({ hints: hints('r1'), unread: true }, {})).toEqual([0, 'key']);
    function better() {
      return { hints: hints('r1') };
    }
  });
  it('힌트 Lv이나 스탯을 못 읽었으면 가질 수 있는 값으로 견준다', () => {
    const lv = (n: number | null) => ({ hints: hints(['k1', n]) });
    expect(both(lv(null), lv(1))).toBe('unread');
    expect(both(lv(null), lv(5))).toBe('unread');
    expect(both(lv(null), lv(1), held('k1', 4))).toBe('same');
    expect(both(lv(null), {})).toEqual([0, 'core']);
    expect(both({ stats: { speed: null } }, { stats: { speed: 5 } })).toBe('unread');
    expect(both({ stats: { wit: null } }, { stats: { speed: 5 } })).toEqual([1, 'stat']);
  });
});

describe('서로 다른 것', () => {
  it('같은 것은 빼고, 목표에 쓰는 것이 먼저다. 세지 않은 힌트도 그렇다고 알린다', () => {
    const { diff } = run(
      {
        aptitudes: [
          { key: 'dirt', up: 1 },
          { key: 'turf', up: 1 },
        ],
        hints: hints('n1', 'k1', 'r1'),
        stats: { speed: 9, power: 9 },
      },
      { hints: hints(['k1', 2], 'r1'), stats: { speed: 9, power: null } },
    );
    expect(diff).toEqual([
      { kind: 'aptitude', key: 'turf', aim: true, values: [1, 0] },
      { kind: 'aptitude', key: 'dirt', aim: false, values: [1, 0] },
      { kind: 'hint', skillId: 'k1', use: true, values: [1, 2] },
      { kind: 'hint', skillId: 'n1', use: false, values: [1, 0] },
      { kind: 'stat', stat: 'power', values: [9, null] },
    ]);
  });
  it('같은 스킬이 두 줄이면 더한다', () => {
    expect(both({ hints: hints('k1', 'k1') }, { hints: hints('k1') })).toEqual([0, 'level']);
  });
});
