import { describe, expect, it } from 'vitest';
import type { TrainingSkillRow } from '@uma/schema/capture';
import type { SkillGrade } from '@uma/schema/goal';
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
