import { describe, expect, it } from 'vitest';
import type { TrainingSkillRow } from '@uma/schema/capture';
import type { SkillGrade } from '@uma/schema/goal';
import type { BudgetSkills } from '../budget/index.ts';
import { buildSkillDictionary, skillOutlines } from './index.ts';

const skills = buildSkillDictionary([
  { id: '1', name: '외장 탱크', cost: 180 },
  { id: '2', name: '좋은 출발', cost: 120 },
  { id: '3', name: '코너 회복○', cost: 170 },
  { id: '4', name: '코너 회복◎', cost: 170 },
]);
const row = (name: string | null, over: Partial<TrainingSkillRow> = {}): TrainingSkillRow => ({
  key: `k:${name}`,
  rect: [0.1, 0.2, 0.8, 0.1],
  name,
  sure: true,
  ...over,
});
const grades: Record<string, SkillGrade> = {
  '1': 'required',
  '2': 'core',
  '3': 'nice',
  '4': 'core',
};
const run = (rows: TrainingSkillRow[], acquired: string[] = []) =>
  skillOutlines(rows, {
    skills,
    gradeOf: (id) => grades[id] ?? null,
    acquired: (id) => acquired.includes(id),
  }).map((o) => [o.skillId, o.tone]);

describe('목표 스킬 테두리 고르기(TRN-12)', () => {
  it('필수와 목표(핵심) 스킬만 그린다. 등급 기호가 다른 스킬은 섞지 않는다', () => {
    expect(run(['외장 탱크', '좋은 출발', '코너 회복○', '코너 회복◎'].map((n) => row(n)))).toEqual([
      ['1', 'required'],
      ['2', 'target'],
      ['4', 'target'],
    ]);
  });

  it('이름을 확실히 읽은 줄만: 한 번만 읽음, 못 읽음, 흐리게 읽음은 뺀다', () => {
    expect(
      run([row('외장 탱크', { sure: false }), row(null), row('외장 텡코'), row('힌트 Lv3')]),
    ).toEqual([]);
  });

  it('이미 배운 스킬에는 그리지 않는다', () => {
    expect(run([row('외장 탱크'), row('좋은 출발')], ['1'])).toEqual([['2', 'target']]);
  });

  it('이름이 한 글자 틀려도 힌트 Lv과 비용이 그 스킬에만 맞으면 그린다(D377)', () => {
    const list = [
      { id: 'gap', name: '틈새 공략', cost: 160 },
      { id: 'full', name: '풀 스로틀', cost: 160 },
      { id: 'front', name: '선입 주저', cost: 130 },
      { id: 'lead', name: '선행 주저', cost: 130 },
    ];
    const dict = buildSkillDictionary(list);
    const tiers: BudgetSkills = {
      byId: (id) => list.find((s) => s.id === id),
      family: (id) => [id],
      lower: () => [],
    };
    const seen = (name: string, hintLv: number | null, cost: number | null, known = true) =>
      skillOutlines([row(name)], {
        skills: dict,
        gradeOf: () => 'required',
        acquired: () => false,
        tiers: known ? tiers : null,
        readOf: () => ({ hintLv, cost }),
      }).map((o) => o.skillId);
    expect(dict.match('틈세 공략')?.score).toBe(0.75);
    expect(seen('틈세 공략', 1, 144)).toEqual(['gap']);
    expect(seen('풀 스로를', 1, 144)).toEqual(['full']);
    // 비용이 맞지 않거나, 못 읽었거나, 비용표가 없으면 이름만으로는 그리지 않는다
    expect(seen('틈세 공략', 1, 150)).toEqual([]);
    expect(seen('틈세 공략', null, 144)).toEqual([]);
    expect(seen('틈세 공략', 1, null)).toEqual([]);
    expect(seen('틈세 공략', 1, 144, false)).toEqual([]);
    // 똑같이 가까운 다른 스킬도 그 비용이면 어느 쪽인지 모른다
    expect(seen('선일 주저', 1, 117)).toEqual([]);
    expect(seen('선행 주저', 1, 117)).toEqual(['lead']);
  });

  it('사전이 없으면 그리지 않는다', () => {
    expect(
      skillOutlines([row('외장 탱크')], {
        skills: null,
        gradeOf: () => 'required',
        acquired: () => false,
      }),
    ).toEqual([]);
  });
});
