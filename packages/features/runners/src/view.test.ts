import { describe, expect, it } from 'vitest';
import type { RunnerAnalysis, RunnerCheck } from '@uma/domain/runner-analysis';
import { checkText, compareRows, countByStatus, staminaText } from './view.ts';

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
