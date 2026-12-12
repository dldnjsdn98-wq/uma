import { describe, expect, it } from 'vitest';
import { ScenarioGimmick, ScenarioGimmicksFile } from '@uma/schema/data';
import { activeGimmicks, gimmicksFor, isGimmickStale, timingLabel, turnLabel } from './gimmicks.ts';

const g = (id: string, timing: object, scenarioId = 'island') =>
  ScenarioGimmick.parse({
    id,
    scenarioId,
    name: id,
    timing,
    choices: ['a'],
    reason: '이유',
    source: 'https://example.com/x',
    checkedAt: '2026-12-01',
  });
const items = [
  g('late', { kind: 'turns', from: 40, to: 44 }),
  g('screen', { kind: 'screen', screen: 'facility' }),
  g('early', { kind: 'turns', from: 7, to: 7 }),
  g('other', { kind: 'turns', from: 1, to: 72 }, 'aoharu'),
];

describe('시나리오 기믹(GDE-04)', () => {
  it('시나리오별 시점 순(턴 → 화면)', () => {
    expect(gimmicksFor(items, 'island').map((x) => x.id)).toEqual(['early', 'late', 'screen']);
    expect(gimmicksFor(items, null)).toEqual([]);
  });
  it('지금 해당하는 기믹: 턴 범위(포함)·같은 화면, 시나리오를 모르면 없음', () => {
    const at = (
      turn: number | null,
      screen: string | null = null,
      scenarioId: string | null = 'island',
    ) => activeGimmicks(items, { scenarioId, turn, screen }).map((x) => x.id);
    expect(at(7)).toEqual(['early']);
    expect(at(44)).toEqual(['late']);
    expect(at(45)).toEqual([]);
    expect(at(null, 'facility')).toEqual(['screen']);
    expect(at(41, 'facility')).toEqual(['late', 'screen']);
    expect(at(7, null, null)).toEqual([]);
  });
  it('턴·시점 표시', () => {
    expect(turnLabel(1)).toBe('주니어 1월 전반');
    expect(turnLabel(38)).toBe('클래식 7월 후반');
    expect(turnLabel(73)).toBe('파이널즈');
    expect(timingLabel({ kind: 'turns', from: 37, to: 40 })).toBe('클래식 7월 전반 ~ 8월 후반');
    expect(timingLabel({ kind: 'turns', from: 24, to: 25 })).toBe(
      '주니어 12월 후반 ~ 클래식 1월 전반',
    );
    expect(timingLabel({ kind: 'screen', screen: 'x' })).toBeNull();
  });
  it('확인 필요: 오래됐거나 그 뒤 패치', () => {
    expect(isGimmickStale('2026-12-01', '2026-12-12')).toBe(false);
    expect(isGimmickStale('2026-01-01', '2026-12-12')).toBe(true);
    expect(isGimmickStale('2026-12-01', '2026-12-12', { lastPatch: '2026-12-05' })).toBe(true);
  });
  it('형식: 추천 1~3개, 턴 from ≤ to, 파일 안 id 중복 금지', () => {
    expect(() => g('x', { kind: 'turns', from: 5, to: 4 })).toThrow();
    expect(() => ScenarioGimmick.parse({ ...items[0], choices: ['a', 'b', 'c', 'd'] })).toThrow();
    const file = (list: object[]) =>
      ScenarioGimmicksFile.safeParse({ schemaVersion: 1, meta: { sources: [] }, items: list });
    expect(file([items[0]!, items[1]!]).success).toBe(true);
    expect(file([items[0]!, items[0]!]).success).toBe(false);
  });
});
