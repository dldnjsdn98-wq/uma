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
});
