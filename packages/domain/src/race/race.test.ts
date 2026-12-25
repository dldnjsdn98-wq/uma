import { describe, expect, it } from 'vitest';
import {
  conditionStyle,
  customRace,
  distanceType,
  distanceTypeId,
  isBasisDistance,
  raceContext,
} from './index.ts';

describe('race', () => {
  it('거리 구분(DOM-03 경계)', () => {
    expect([1200, 1300, 1400, 1401, 1500, 1600, 1800, 1801, 2400, 2401].map(distanceType)).toEqual([
      'short',
      'short',
      'short',
      'mile',
      'mile',
      'mile',
      'mile',
      'middle',
      'middle',
      'long',
    ]);
    expect(distanceTypeId(2200)).toBe(3);
  });

  it('근간 거리', () => {
    expect(isBasisDistance(2400)).toBe(true);
    expect(isBasisDistance(2200)).toBe(false);
  });

  it('대도주는 도주로 판정', () => {
    expect(conditionStyle('escape')).toBe(1);
    expect(conditionStyle(3)).toBe(3);
  });

  it('대회 → 컨텍스트: 문자열 경기장 id, 0·null은 미확인', () => {
    const r = raceContext({
      ground: 1,
      distance: 2600,
      trackId: '10001',
      turn: 0,
      season: 3,
      weather: null,
      condition: null,
    });
    expect(r).toMatchObject({ trackId: 10001, turn: null, season: 3, weather: null });
    expect(r.rules.banned).toEqual([]);
  });

  it('직접 입력 대회는 금지 정책을 물려받지 않는다', () => {
    const r = customRace({
      ground: 2,
      distance: 1600,
      trackId: null,
      turn: 2,
      season: null,
      weather: null,
      condition: null,
      banned: ['혜안'],
    });
    expect(r.rules.policy).toBeNull();
    expect(r.rules.banDebuffs).toBe(false);
    expect(r.rules.bannedKeys.has('혜안')).toBe(true);
  });
});
