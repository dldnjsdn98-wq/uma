import { describe, expect, it } from 'vitest';
import type { CardAptitudes } from '@uma/schema/data';
import { runnerFit, suggestRunners, targetAptitudeKeys } from './runner.ts';

const apt = (o: Partial<CardAptitudes> = {}): CardAptitudes => ({
  turf: 7,
  dirt: 1,
  short: 3,
  mile: 5,
  middle: 7,
  long: 5,
  runner: 3,
  leader: 7,
  betweener: 5,
  chaser: 2,
  ...o,
});
const target = { ground: 1, distance: 2200, pace: '2' as const };

describe('목표에 맞는 육성 우마무스메 추천', () => {
  it('목표 적성 칸: 마장·거리 구분·각질(대도주는 도주)', () => {
    expect(targetAptitudeKeys(target)).toEqual({
      ground: 'turf',
      distance: 'middle',
      style: 'leader',
    });
    expect(targetAptitudeKeys({ ground: 2, distance: 1200, pace: 'escape' })).toEqual({
      ground: 'dirt',
      distance: 'short',
      style: 'runner',
    });
  });

  it('모자란 단계와 필요한 적인자 별(DOM-02)', () => {
    const a = runnerFit({ id: '1', aptitudes: apt() }, target);
    expect(a).toMatchObject({ shortfall: 0, starsNeeded: 0, guideRunner: false });
    const b = runnerFit({ id: '2', aptitudes: apt({ middle: 5, leader: 6 }) }, target);
    expect(b).toMatchObject({ shortfall: 3, starsNeeded: 4 + 1 });
    // G(1) → A는 6단계라 인자로 못 올린다
    expect(runnerFit({ id: '3', aptitudes: apt({ turf: 1 }) }, target).starsNeeded).toBeNull();
  });

  it('정렬: 올릴 수 있음 → 모자람 적음 → 공략 주자 → 적성 합 → id', () => {
    const cards = [
      { id: '10', aptitudes: apt({ turf: 1 }) }, // 못 올림
      { id: '20', aptitudes: apt({ middle: 6 }) }, // 1단계 모자람
      { id: '30', aptitudes: apt() }, // 딱 A
      { id: '40', aptitudes: apt({ leader: 8 }) }, // S 우대
      { id: '50', aptitudes: apt() }, // 공략 주자
    ];
    const r = suggestRunners(cards, { ...target, guideRunnerIds: ['50'] }, 10);
    expect(r.map((s) => s.cardId)).toEqual(['50', '40', '30', '20', '10']);
    expect(r[0]!.guideRunner).toBe(true);
    expect(suggestRunners(cards, target, 2)).toHaveLength(2);
  });
});
