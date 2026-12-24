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
const at = (turn: number, skillPt: number, run = 'r1') => ({ run, seq: 10, turn, skillPt });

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
    const base = { hintLv: 3, acquired: false, old: false };
    expect(v.hud(at(8, 25))).toEqual({
      kind: 'spent',
      turn: 8,
      points: 256,
      from: 10,
      unread: false,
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

  const visit = (v: ReturnType<typeof createSkillVisit>, now: ReturnType<typeof at>) => {
    v.screen('training-skills', now);
    v.row(row('k1', '외장 탱크', 144), false);
    v.screen('training-hud', now);
  };

  it('사지 않고 나온 뒤에는 다음에 들어갈 때의 Pt부터 센다', () => {
    const v = createSkillVisit();
    visit(v, at(8, 281));
    expect(v.hud(at(8, 300))).toBeNull();
    visit(v, at(8, 300));
    expect(v.hud(at(8, 156))).toMatchObject({ points: 144 });
    // 나온 것을 읽지 못하고 턴이 바뀌었어도
    visit(v, at(8, 156));
    visit(v, at(9, 200));
    expect(v.hud(at(9, 56))).toMatchObject({ turn: 9, points: 144 });
  });

  it('Pt를 확인하기 전에 다시 들어갔으면 이어서 센다', () => {
    const v = createSkillVisit();
    visit(v, at(8, 281));
    v.screen('training-skills', null);
    v.row(row('k2', '좋은 출발', 90), false);
    v.screen('training-hud', null);
    expect(v.hud(at(8, 47))).toMatchObject({ points: 234, rows: [{ cost: 144 }, { cost: 90 }] });
  });

  it('다른 기록으로 바꾸면 앞의 방문은 버린다', () => {
    const v = createSkillVisit();
    visit(v, at(8, 281, 'r1'));
    expect(v.hud(at(8, 150, 'r2'))).toBeNull();
  });

  it('보였는데 이름을 읽지 못한 줄이 있으면 적어 둔다', () => {
    const v = createSkillVisit();
    v.screen('training-skills', at(8, 281));
    const shown = (moving: boolean, ...keys: string[]) =>
      v.visible({ moving, rows: keys.map((key) => ({ key })) } as never);
    shown(false, 'k1', 'k2');
    v.row(row('k1', '외장 탱크', 144), false);
    v.screen('training-hud', null);
    expect(v.hud(at(8, 137))).toMatchObject({ unread: true });
  });
});
