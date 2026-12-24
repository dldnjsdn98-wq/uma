import { describe, expect, it } from 'vitest';
import type { FactorRaisingInput } from '@uma/schema/factors';
import { mergeRaising } from './raising.ts';

const raising = (over: Partial<FactorRaisingInput> = {}): FactorRaisingInput => ({
  scenario: null,
  trainee: null,
  supports: [null, null, null, null, null, null],
  parents: [null, null],
  hintSkillIds: [],
  source: 'training',
  ...over,
});

describe('mergeRaising', () => {
  it('앞의 값이 없으면 그대로', () => {
    const next = raising({ trainee: '1' });
    expect(mergeRaising(undefined, next)).toEqual({ raising: next, kept: [] });
  });
  it('기록에 없는 칸은 앞의 값을 남기고, 있는 칸은 바꾼다', () => {
    const prev = raising({
      scenario: 'a',
      trainee: '1',
      parents: ['mom', 'dad'],
      hintSkillIds: ['9'],
      source: 'manual',
    });
    const { raising: out, kept } = mergeRaising(
      prev,
      raising({ trainee: '1', supports: ['7', null, null, null, null, null] }),
    );
    expect(out).toEqual({
      ...prev,
      supports: ['7', null, null, null, null, null],
      source: 'training',
    });
    expect(kept).toEqual(['scenario', 'parents', 'hints']);
  });
  it('육성마가 서로 다르면 다른 육성이라 아무것도 남기지 않는다(D173)', () => {
    const prev = raising({
      scenario: 'a',
      trainee: '1',
      supports: ['1', '2', null, null, null, null],
      parents: ['mom', null],
      hintSkillIds: ['9'],
    });
    const next = raising({ trainee: '2' });
    expect(mergeRaising(prev, next)).toEqual({ raising: next, kept: [] });
    // 한쪽이라도 모르면 남긴다
    expect(mergeRaising(prev, raising()).kept).toHaveLength(5);
    expect(mergeRaising({ ...prev, trainee: null }, next).kept).toContain('supports');
  });
  it('모두 있으면 남는 것이 없다', () => {
    const prev = raising({ scenario: 'a', parents: ['mom', 'dad'] });
    const next = raising({ scenario: 'b', parents: ['x', 'y'] });
    expect(mergeRaising(prev, next)).toEqual({ raising: next, kept: [] });
  });
  it('한 칸만 아는 부모는 나머지를 채우고, 자리가 바뀌어도 같은 부모를 두 번 넣지 않는다', () => {
    const prev = raising({ parents: ['dad', 'mom'] });
    expect(mergeRaising(prev, raising({ parents: ['mom', null] })).raising.parents).toEqual([
      'mom',
      'dad',
    ]);
    const one = raising({ parents: ['mom', null] });
    expect(mergeRaising(one, raising({ parents: [null, 'mom'] }))).toMatchObject({
      raising: { parents: [null, 'mom'] },
      kept: [],
    });
  });
  it('서포트도 빈 칸만 채운다', () => {
    const prev = raising({ supports: ['1', '2', '3', '4', '5', '6'] });
    const next = raising({ supports: ['7', '1', null, '4', null, '3'] });
    expect(mergeRaising(prev, next).raising.supports).toEqual(['7', '1', '2', '4', '5', '3']);
  });
});
