import { describe, expect, it } from 'vitest';
import type { IslandMain } from '@uma/schema/capture';
import { compactLog, latestTurn, replay, type TrainingEntry } from './index.ts';

const main: IslandMain = { left: 82, goal: 'plan', done: false, raceGain: 21 };
let seq = 0;
const hud = (dateText: string, key: string, islandMain?: IslandMain) =>
  ({
    kind: 'hud',
    seq: ++seq,
    key,
    at: seq * 1000,
    dateText,
    turnsLeft: 9,
    stats: [350, 230, 196, 154, 228],
    skillPt: 295,
    moodText: '양호',
    energy: 67,
    ...(islandMain ? { islandMain } : {}),
  }) as TrainingEntry;
const last = (...log: TrainingEntry[]) => latestTurn(replay(compactLog(log)))?.islandMain;
const DATE = '주니어급 9월 전반';

describe('메인의 건설 Pt를 같은 턴에서 잇기(D385)', () => {
  it('훈련 메뉴처럼 칸이 없는 HUD가 와도 이 턴에 읽은 값을 둔다', () => {
    for (const key of ['a', 'b']) expect(last(hud(DATE, 'a', main), hud(DATE, key))).toEqual(main);
  });
  it('못 읽은 칸만 앞의 값으로 채운다. 계획을 채웠으면 남은 양을 잇지 않는다', () => {
    const now = { left: null, goal: null, done: false, raceGain: null };
    expect(last(hud(DATE, 'a', main), hud(DATE, 'b', now))).toEqual(main);
    const done = { ...now, done: true };
    expect(last(hud(DATE, 'a', main), hud(DATE, 'b', done))).toEqual({ ...done, raceGain: 21 });
  });
  it('다음 턴으로 넘기지 않는다', () => {
    const next = { ...hud('주니어급 9월 후반', 'b'), turnsLeft: 8 } as TrainingEntry;
    expect(last(hud(DATE, 'a', main), next)).toBeUndefined();
  });
});
