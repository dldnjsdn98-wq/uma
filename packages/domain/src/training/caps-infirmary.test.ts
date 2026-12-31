/** 스탯의 상한과 [양호실]을 턴에 담기(T31) */
import { describe, expect, it } from 'vitest';
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  compactLog,
  entryFromRecognition,
  latestTurn,
  replay,
  type TrainingEntry,
} from './index.ts';

let seq = 0;
const hud = (dateText: string, key: string, x: object = {}) =>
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
    ...x,
  }) as TrainingEntry;
const last = (...log: TrainingEntry[]) => latestTurn(replay(compactLog(log)))!;
const [SEP, SEP2] = ['주니어급 9월 전반', '주니어급 9월 후반'] as const;
const CAPS = [1850, 1200, 1700, 1200, 1200];

describe('인식 사건 → 기록', () => {
  const event = (x: object) =>
    entryFromRecognition({
      type: 'training-hud',
      at: 0,
      key: 'k',
      dateText: SEP,
      turnsLeft: 9,
      stats: [350, 230, 196, 154, 228],
      skillPt: 295,
      moodText: null,
      energy: null,
      ...x,
    } as RecognitionEvent)!.body;
  it('읽은 칸만 담는다. 꺼진 것(false)도 읽은 것이다', () => {
    expect(event({ statCaps: CAPS, infirmary: false })).toMatchObject({
      statCaps: CAPS,
      infirmary: false,
    });
    for (const x of [{}, { statCaps: [null, null, null, null, null] }]) {
      expect(event(x)).not.toHaveProperty('statCaps');
      expect(event(x)).not.toHaveProperty('infirmary');
    }
  });
});

describe('상한', () => {
  it('못 읽은 칸은 앞에서 읽은 것이고, 다음 턴에도 이어 쓴다', () => {
    const some = [1851, null, null, null, null];
    for (const key of ['a', 'b']) {
      const both = [hud(SEP, 'a', { statCaps: CAPS }), hud(SEP, key, { statCaps: some })];
      expect(last(...both).statCaps).toEqual([1851, 1200, 1700, 1200, 1200]);
      expect(last(...both, hud(SEP2, 'c', { turnsLeft: 8 })).statCaps![0]).toBe(1851);
    }
  });
  it('턴이 되돌아가면(다른 육성을 이어 적음) 앞 육성의 상한을 쓰지 않는다', () => {
    const next = hud('주니어급 8월 전반', 'b', { stats: [150, 130, 96, 104, 128], skillPt: 90 });
    const s = replay(compactLog([hud(SEP, 'a', { statCaps: CAPS }), next]));
    expect(s.turns.find((t) => t.dateText === '주니어급 8월 전반')).not.toHaveProperty('statCaps');
  });
  it('한 번도 못 읽었거나 옛 기록이면 칸이 없다', () => {
    expect(last(hud(SEP, 'a'))).not.toHaveProperty('statCaps');
    expect(last(hud(SEP, 'a'))).not.toHaveProperty('infirmary');
  });
});

describe('양호실', () => {
  it('같은 턴에서는 훈련 메뉴를 봐도 남고, 다시 읽으면 그 값이다', () => {
    for (const key of ['a', 'b']) {
      const lit = hud(SEP, 'a', { infirmary: true });
      expect(last(lit, hud(SEP, key)).infirmary).toBe(true);
      expect(last(lit, hud(SEP, key, { infirmary: false })).infirmary).toBe(false);
    }
  });
  it('다음 턴으로 넘기지 않는다', () => {
    for (const key of ['a', 'b'])
      expect(
        last(hud(SEP, 'a', { infirmary: true }), hud(SEP2, key, { turnsLeft: 8 })),
      ).not.toHaveProperty('infirmary');
  });
});
