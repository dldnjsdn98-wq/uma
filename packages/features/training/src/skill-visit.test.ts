import { describe, expect, it } from 'vitest';
import { createSkillVisit } from './skill-visit.ts';

const row = (key: string, name: string, cost: number | null, acquired = false) =>
  ({
    type: 'training-skill',
    at: 0,
    key,
    name,
    hintLv: cost === null ? null : 3,
    cost,
    ...(acquired ? { acquired } : {}),
    raw: [],
  }) as never;
const at = (turn: number, skillPt: number) => ({ turn, skillPt });

describe('스킬 화면에 다녀옴(D188)', () => {
  it('Pt가 줄었으면 쓴 Pt와 읽은 줄을 남긴다. 획득으로 바뀐 줄은 앞의 비용을 지킨다', () => {
    const v = createSkillVisit();
    v.screen('training-skills', at(8, 281));
    v.row(row('k1:0', '고유 스킬', null, true), false);
    v.row(row('k1:1', '스태미나 이터', 112), false);
    v.row(row('k1:2', '외장 탱크', 144), false);
    v.screen('other', at(8, 281));
    v.screen('training-skills', at(8, 281));
    v.row(row('k1:2', '외장 탱크', null, true), false);
    v.row(row('k2:5', '좋은 출발', null, true), false);
    v.row(row('k2:6', '미련 없음', null, true), true);
    v.screen('training-hud', at(8, 281));
    expect(v.hud(at(8, 281))).toBeNull();
    const base = { hintLv: 3, acquired: false, old: false };
    expect(v.hud(at(8, 25))).toEqual({
      kind: 'spent',
      turn: 8,
      points: 256,
      rows: [
        { ...base, name: '고유 스킬', cost: null, hintLv: null, acquired: true, old: true },
        { ...base, name: '스태미나 이터', cost: 112 },
        { ...base, name: '외장 탱크', cost: 144, acquired: true },
        { ...base, name: '좋은 출발', cost: null, hintLv: null, acquired: true },
        { ...base, name: '미련 없음', cost: null, hintLv: null, acquired: true, old: true },
      ],
    });
    // 한 번만 남긴다
    expect(v.hud(at(8, 25))).toBeNull();
  });

  it('턴이 바뀌었거나, 들어갈 때 Pt를 몰랐거나, 읽은 줄이 없으면 남기지 않는다', () => {
    const v = createSkillVisit();
    v.screen('training-skills', at(8, 281));
    v.row(row('a', '외장 탱크', 144), false);
    expect(v.hud(at(9, 100))).toBeNull();
    expect(v.hud(at(9, 50))).toBeNull();
    v.screen('training-hud', at(9, 50));
    v.screen('training-skills', null);
    v.row(row('b', '외장 탱크', 144), false);
    expect(v.hud(at(9, 10))).toBeNull();
    v.screen('training-hud', at(9, 10));
    v.screen('training-skills', at(9, 200));
    expect(v.hud(at(9, 10))).toBeNull();
  });
});
