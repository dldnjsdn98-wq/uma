/** 스킬을 산 뒤 스킬 화면에서 읽은 스킬 Pt(B13)를 기록에 적은 다음의 턴별 값 */
import { describe, expect, it } from 'vitest';
import { compactLog, hudWithSkillPt, replay, type TrainingEntry } from './index.ts';

const DATES = ['4월 전반', '4월 후반', '5월 전반'];
type Log = readonly TrainingEntry[];
const add = (log: Log, key: string, body: object): Log =>
  compactLog([...log, { seq: log.length + 1, at: 0, key, ...body } as TrainingEntry]);
/** k번째 턴의 육성 화면. agree 0 = 가려졌거나 확인을 기다려, 앞에서 낸 값을 그대로 냄 */
const hud = (log: Log, k: number, skillPt: number, agree: number, key = `h${k}`) =>
  add(log, key, {
    kind: 'hud',
    dateText: `클래식급 ${DATES[k]}`,
    turnsLeft: 9 - k,
    stats: [300, 200, 250, 150, 220],
    skillPt,
    moodText: null,
    energy: 80,
    agree: { stats: [2, 2, 2, 2, 2], skillPt: agree },
  });
const learned = (log: Log, skillPt: number) => {
  const { key, body } = hudWithSkillPt(log, skillPt)!;
  return add(log, key, body);
};
const pts = (log: Log) => replay(log, {}).turns.map((t) => [t.skillPt, !!t.carried?.skillPt]);

describe('산 뒤의 스킬 Pt', () => {
  const bought = learned(hud([], 0, 305, 2), 205);
  it('새 화면에서 가려져 나온 사기 전의 값으로 되돌아가지 않는다', () => {
    expect(pts(bought)).toEqual([[205, false]]);
    const next = hud(bought, 1, 305, 0);
    expect(pts(next)).toEqual([
      [205, false],
      [205, true],
    ]);
    expect(pts(hud(next, 2, 305, 0)).at(-1)).toEqual([205, true]);
    // 같은 턴이어도 그렇다
    expect(pts(hud(bought, 0, 305, 0, 'again'))).toEqual([[205, false]]);
  });
  it('산 화면이 가려진 채 다시 나온 뒤에도 그렇다', () => {
    expect(pts(hud(hud(bought, 0, 305, 0), 1, 305, 0)).at(-1)).toEqual([205, true]);
  });
  it('새로 읽은 값은 받고, 그 뒤로는 가려진 값을 전처럼 쓴다', () => {
    const read = hud(hud(bought, 1, 305, 0), 1, 235, 1);
    expect(pts(read).at(-1)).toEqual([235, false]);
    expect(pts(hud(read, 2, 240, 0)).at(-1)).toEqual([240, true]);
  });
  describe('데뷔 전에는 남은 턴을 못 읽으면 값이 오른 것으로 다음 턴을 짐작한다', () => {
    const before = (log: Log, key: string, x: { left: number | null; pt: number; agree: number }) =>
      add(log, key, {
        kind: 'hud',
        dateText: '주니어급 데뷔 이전',
        turnsLeft: x.left,
        stats: [130, 110, 120, 90, 100],
        skillPt: x.pt,
        moodText: null,
        energy: 80,
        agree: { stats: [2, 2, 2, 2, 2], skillPt: x.agree },
      });
    const turns = (log: Log) => replay(log, {}).turns.map((t) => [t.turn, t.skillPt]);
    const first = learned(before([], 'h0', { left: 6, pt: 305, agree: 2 }), 205);
    const [[turn]] = turns(first) as [[number, number]];
    it('가려져 나온 사기 전의 값은 오른 것이 아니다', () => {
      const same = before(first, 'h1', { left: null, pt: 305, agree: 0 });
      expect(turns(same)).toEqual([[turn, 205]]);
      // 다음 턴을 읽으면 바로 이어진다
      const next = before(same, 'h2', { left: 5, pt: 305, agree: 0 });
      expect(turns(next)).toEqual([
        [turn, 205],
        [turn + 1, 205],
      ]);
    });
    it('새로 읽어 올랐으면 전처럼 다음 턴이다', () => {
      expect(turns(before(first, 'h1', { left: null, pt: 235, agree: 1 }))).toEqual([
        [turn, 205],
        [turn + 1, 235],
      ]);
    });
    it('올라서 다음 턴으로 짐작한 뒤에 사도 그 턴은 남는다', () => {
      const start = before([], 'h0', { left: 6, pt: 205, agree: 2 });
      const guessed = before(start, 'h1', { left: null, pt: 235, agree: 2 });
      const both = (pt: number) => [
        [turn, 205],
        [turn + 1, pt],
      ];
      expect(turns(guessed)).toEqual(both(235));
      const bought = learned(guessed, 135);
      expect(turns(bought)).toEqual(both(135));
      // 이어서 더 사거나, 같은 육성 화면을 가린 채로 또는 새로 읽어도 그렇다
      expect(turns(learned(bought, 35))).toEqual(both(35));
      expect(turns(before(bought, 'h1', { left: null, pt: 235, agree: 0 }))).toEqual(both(135));
      const read = before(bought, 'h1', { left: null, pt: 135, agree: 2 });
      expect(turns(read)).toEqual(both(135));
      // 남은 턴을 읽으면 바로 그 턴이다
      expect(turns(before(read, 'h2', { left: 5, pt: 135, agree: 2 }))).toEqual(both(135));
    });
    it('산 뒤에 그 화면에서 새로 읽은 값이 올랐으면 그것도 근거다', () => {
      const start = before([], 'h0', { left: 6, pt: 205, agree: 2 });
      const bought = learned(before(start, 'h1', { left: null, pt: 205, agree: 2 }), 190);
      expect(turns(before(bought, 'h1', { left: null, pt: 240, agree: 2 }))).toEqual([
        [turn, 205],
        [turn + 1, 240],
      ]);
    });
    it('산 뒤에 오른 값을 읽고 다시 사도 그 턴은 남는다', () => {
      const h1 = (log: Log, pt: number, agree = 2) => before(log, 'h1', { left: null, pt, agree });
      const start = before([], 'h0', { left: 6, pt: 205, agree: 2 });
      const risen = h1(learned(h1(start, 205), 190), 240);
      const both = [
        [turn, 205],
        [turn + 1, 140],
      ];
      const again = learned(risen, 140);
      expect(turns(again)).toEqual(both);
      // 그 뒤에 같은 화면을 가린 채로 또는 새로 읽어도 그렇다
      expect(turns(h1(again, 240, 0))).toEqual(both);
      expect(turns(h1(again, 140))).toEqual(both);
      // 처음에 오른 것이 근거였으면 그것도 남는다
      const first = h1(learned(h1(start, 235), 135), 150);
      expect(turns(learned(first, 140))).toEqual(both);
      // 사기 전에 바로잡힌 오독은 근거가 아니다
      expect(turns(learned(h1(risen, 190), 140))).toEqual([[turn, 140]]);
    });
    it('사기 전의 값이 그대로였거나 가려져 있었으면 다음 턴으로 짐작하지 않는다', () => {
      const start = before([], 'h0', { left: 6, pt: 205, agree: 2 });
      const same = before(start, 'h1', { left: null, pt: 205, agree: 2 });
      expect(turns(learned(same, 105))).toEqual([[turn, 105]]);
      const hidden = before(first, 'h1', { left: null, pt: 305, agree: 0 });
      expect(turns(learned(hidden, 105))).toEqual([[turn, 105]]);
    });
    it('그 턴의 Pt를 사용자가 고쳤어도 그렇다', () => {
      const edited = add(before([], 'h0', { left: 6, pt: 305, agree: 2 }), 'm', {
        kind: 'set-turn',
        turn,
        skillPt: 210,
      });
      // 고친 값은 그 기록보다 뒤에 온다: 산 뒤의 값을 적은 기록은 새 key다
      const body = { ...hudWithSkillPt(edited, 205)!.body };
      const log = before(add(edited, 'h1', body), 'h2', { left: null, pt: 305, agree: 0 });
      expect(turns(log)).toEqual([[turn, 210]]);
    });
  });
});
