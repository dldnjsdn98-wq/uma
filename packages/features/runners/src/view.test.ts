import { describe, expect, it } from 'vitest';
import type { RunnerAnalysis, RunnerCheck } from '@uma/domain/runner-analysis';
import { checkText, compareRows, countByStatus, headline, nextStep, staminaText } from './view.ts';

const names = (id: string) => ({ '1': '충동' })[id] ?? id;
const rule = (actual: number, required: number) => ({
  ruleId: 'r',
  kind: 'recovery' as const,
  status: 'fail' as const,
  actual,
  required,
  skills: [],
});
const missing: RunnerAnalysis['stamina'] = { kind: 'missing', gaps: ['stats', 'style'] };
const verdict = (now: string, best: string | null) =>
  ({
    kind: 'result',
    result: { verdict: now },
    best: best && { verdict: best },
  }) as unknown as RunnerAnalysis['stamina'];
const analysis = (checks: RunnerCheck[], patch: Partial<RunnerAnalysis> = {}): RunnerAnalysis => ({
  goalId: 'g',
  hasSkills: true,
  guideKind: null,
  checks,
  missing: [],
  coverage: { required: { have: 0, total: 0 }, core: { have: 3, total: 10 } },
  skills: {
    groups: { speed: [], acceleration: [], recovery: [], other: [] },
    unusable: [],
    unknown: [],
  },
  stats: [{ key: 'speed', value: 1500, target: 1600, diff: -100, weight: 0.3 }],
  stamina: missing,
  ...patch,
});
const trigger = (status: 'fail' | 'pass' | 'unknown', kinds: ('unique' | 'evolution')[]) =>
  ({
    kind: 'trigger',
    status,
    need: { skillId: '1', kinds, forSkillIds: [], owned: status === 'pass' },
  }) satisfies RunnerCheck;

describe('점검 문구', () => {
  const text = (c: RunnerCheck) => checkText(c, { stamina: missing }, names);

  it('고유·진화 발동', () => {
    expect(text(trigger('fail', ['unique', 'evolution']))).toEqual({
      title: '고유와 진화 발동',
      value: '충동 없음',
    });
    expect(text(trigger('pass', ['evolution']))).toEqual({
      title: '진화 발동',
      value: '충동 있음',
    });
    expect(text(trigger('unknown', ['unique'])).value).toBe('스킬 미입력');
  });

  it('스탯은 낮은 것과 넣지 않은 것을 나눠 적는다', () => {
    const c = { kind: 'stats' as const, status: 'fail' as const };
    expect(text({ ...c, short: ['speed'], empty: ['wit'] }).value).toBe('스피드 낮음, 지능 미입력');
    expect(text({ ...c, status: 'pass', short: [], empty: [] }).value).toBe('모두 목표 이상');
  });

  it('온존은 회복이 언제 나오느냐에 달리면 둘 다 적는다', () => {
    expect(staminaText(verdict('avoid', null))).toBe('온존 피함');
    expect(staminaText(verdict('finish', 'ample'))).toBe('완주만, 회복이 일찍 나오면 여유');
    expect(staminaText(verdict('ample', 'ample'))).toBe('여유');
    expect(staminaText(missing)).toBe('스탯 미입력, 각질 적성 미입력');
  });
});

const checksOf = (fail: number, unknown: number, pass: number): RunnerCheck[] => [
  ...Array.from({ length: fail }, () => trigger('fail', ['unique'])),
  ...Array.from({ length: unknown }, () => trigger('unknown', ['unique'])),
  ...Array.from({ length: pass }, () => trigger('pass', ['unique'])),
];

describe('점검 결과 한 문장', () => {
  it.each([
    ['부족한 것과 모르는 것', [3, 4, 1], 0, '3가지가 부족하고\n4가지는 아직 몰라요'],
    ['모르는 것이 없으면 전체 가운데', [3, 0, 5], 0, '8가지 가운데\n3가지가 부족해요'],
    ['부족한 것이 없어도 모르는 것을 말한다', [0, 2, 6], 0, '6가지를 갖췄고\n2가지는 아직 몰라요'],
    ['모두 갖췄을 때만 모두라고 한다', [0, 0, 8], 0, '점검한 8가지를\n모두 갖췄어요'],
    ['아무것도 모르면 할 일', [0, 8, 0], 0, '스탯과 스킬을 넣으면\n점검할 수 있어요'],
    [
      '읽은 값만 있으면 확인할 것',
      [0, 7, 0],
      15,
      '사진에서 읽은 값 15개를\n확인하면 점검할 수 있어요',
    ],
    ['이미 아는 것이 있으면 결과가 먼저', [1, 6, 1], 15, '1가지가 부족하고\n6가지는 아직 몰라요'],
  ] as const)('%s', (_, [fail, unknown, pass], review, text) => {
    expect(headline(checksOf(fail, unknown, pass), review)).toBe(text);
  });
});

describe('지금 할 일', () => {
  const step = (hasSkills: boolean, unknown: number, review: number, cards: number) =>
    nextStep({ hasSkills, checks: checksOf(1, unknown, 1) }, review, cards);
  it('읽은 값 확인, 스킬 넣기, 카드 찾기, 빈 값 순이다', () => {
    expect(step(true, 3, 2, 5)).toBe('confirm');
    expect(step(false, 3, 0, 0)).toBe('fill');
    expect(step(true, 3, 0, 5)).toBe('cards');
    expect(step(true, 3, 0, 0)).toBe('fill');
    expect(step(true, 0, 0, 0)).toBeNull();
  });
});

describe('비교표', () => {
  const a = analysis([
    trigger('fail', ['unique']),
    { kind: 'aptitude', status: 'unknown', target: 'ground', key: 'turf', rule: rule(0, 7) },
    { kind: 'aptitude', status: 'pass', target: 'style', key: 'betweener', rule: rule(8, 7) },
    { kind: 'stamina', status: 'unknown' },
  ]);
  const b = analysis([{ kind: 'recovery', status: 'fail', rule: rule(1.5, 7) }], {
    stats: [{ key: 'speed', value: null, target: 1600, diff: null, weight: 0.3 }],
  });
  const rows = compareRows([a, b], names, '3');
  const cells = (key: string) => rows.find((r) => r.key === key)?.cells;

  it('없는 값은 비우고, 모두 비면 줄을 두지 않는다', () => {
    expect(cells('stat:speed')?.map((c) => c.text)).toEqual(['1,500 (-100)', '–']);
    expect(cells('core')?.map((c) => c.text)).toEqual(['3/10', '3/10']);
    expect(cells('required')).toBeUndefined();
    expect(cells('acceleration')).toBeUndefined();
  });

  it('적성은 칸을 모두 적고 가장 나쁜 상태를 붙인다', () => {
    expect(cells('aptitude')?.[0]).toEqual({ status: 'unknown', text: '잔디 미입력, 선입 S' });
    expect(cells('stamina')?.[0]?.text).toBe('입력 부족');
    expect(cells('trigger')?.[0]).toEqual({ status: 'fail', text: '충동 없음' });
  });

  it('상태별 개수', () => {
    expect(countByStatus(a.checks)).toEqual({ fail: 1, unknown: 2, pass: 1 });
  });
});

it('비교표: 주자마다 핵심을 고른 공략이 다르면 기준을 적고, 같으면 적지 않는다', () => {
  const basis = (...kinds: RunnerAnalysis['guideKind'][]) =>
    compareRows(
      kinds.map((guideKind) => analysis([], { guideKind })),
      names,
      '3',
    )
      .find((r) => r.key === 'basis')
      ?.cells.map((c) => c.text);
  expect(basis(null, 'common', 'own', 'none')).toEqual([
    '목표의 공략',
    '선입 공통 공략',
    '이 주자의 공략',
    '계산 가치',
  ]);
  expect(basis(null, null)).toBeUndefined();
});
