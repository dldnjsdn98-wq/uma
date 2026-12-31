import { describe, expect, it } from 'vitest';
import { raceContext } from '../race/index.ts';
import {
  conditionContext,
  evaluateCondition,
  isSuitable,
  judgeSkill,
  parseCondition,
  type JudgeableSkill,
} from './index.ts';

// 한신 잔디 2200m 우회전 여름, 날씨·상태 미확인
const race = raceContext({
  ground: 1,
  distance: 2200,
  trackId: '10009',
  turn: 1,
  season: 2,
  weather: null,
  condition: null,
  banned: ['금지 스킬'],
});
const sk = (condition: string, o: Partial<JudgeableSkill> = {}): JudgeableSkill => ({
  id: '1',
  name: '테스트',
  rarity: 1,
  inherited: false,
  conditionGroups: [{ precondition: '', condition }],
  ...o,
});

describe('parseCondition', () => {
  it('OR·AND 분해와 캐시', () => {
    const ast = parseCondition('distance_type==3&phase>=2@corner==1');
    expect(ast.branches).toHaveLength(2);
    expect(ast.branches[0]).toEqual([
      { kind: 'compare', key: 'distance_type', op: '==', value: 3 },
      { kind: 'compare', key: 'phase', op: '>=', value: 2 },
    ]);
    expect(parseCondition('distance_type==3&phase>=2@corner==1')).toBe(ast);
  });
  it('빈 식은 항 없는 분기 하나, 문법 밖은 raw', () => {
    expect(parseCondition('').branches).toEqual([[]]);
    expect(parseCondition('foo').branches[0]![0]).toEqual({ kind: 'raw', text: 'foo' });
  });
  it('숫자가 든 키도 항으로 읽는다', () => {
    expect(parseCondition('order_rate_in50_continue==1&phase>=2').branches[0]).toEqual([
      { kind: 'compare', key: 'order_rate_in50_continue', op: '==', value: 1 },
      { kind: 'compare', key: 'phase', op: '>=', value: 2 },
    ]);
  });
});

describe('evaluateCondition', () => {
  const ctx = conditionContext(race, 2);
  it('정적 키 일치 수와 모르는 키', () => {
    expect(evaluateCondition(parseCondition('rotation==1&running_style==2&phase>=2'), ctx)).toEqual(
      [{ matched: 2, unknownKeys: ['phase'] }],
    );
  });
  it('불일치 분기는 빠진다', () => {
    expect(evaluateCondition(parseCondition('ground_type==2@season==2'), ctx)).toEqual([
      { matched: 1, unknownKeys: [] },
    ]);
  });
  it('값을 모르는 정적 키(날씨)는 통과', () => {
    expect(evaluateCondition(parseCondition('weather==3'), ctx)[0]!.unknownKeys).toEqual([
      'weather',
    ]);
  });
});

describe('judgeSkill', () => {
  it('정적 일치 / 확인 필요 / 불일치 / 금지', () => {
    expect(judgeSkill(sk('rotation==1'), race, 2)).toMatchObject({
      verdict: 'ok',
      reason: 'static-match',
      matches: 1,
    });
    expect(judgeSkill(sk('order_rate<=50'), race, 2)).toMatchObject({
      verdict: 'dynamic',
      unknownKeys: ['order_rate'],
    });
    expect(judgeSkill(sk('running_style==4'), race, 2)).toMatchObject({
      verdict: 'ng',
      reason: 'mismatch',
    });
    expect(judgeSkill(sk('rotation==1', { name: '금지 스킬' }), race, 2).verdict).toBe('banned');
  });
  it('대도주는 도주 조건으로', () => {
    expect(judgeSkill(sk('running_style==1'), race, 'escape').verdict).toBe('ok');
  });
  it('근간 거리 키(is_basis_distance) 판정', () => {
    expect(judgeSkill(sk('is_basis_distance==1'), race, 2).verdict).toBe('ng');
    expect(judgeSkill(sk('is_basis_distance==0'), race, 2).verdict).toBe('ok');
  });
  it('자기 페널티는 조건이 맞아도 부적합', () => {
    const j = judgeSkill(sk('season==2', { harm: 'penalty' }), race, 2);
    expect(j).toMatchObject({ verdict: 'ng', reason: 'penalty' });
    expect(isSuitable(j)).toBe(false);
  });
  it('사전 조건 × 조건 분기', () => {
    const s = sk('', {
      conditionGroups: [
        { precondition: 'running_style==3', condition: 'rotation==1' },
        { precondition: '', condition: 'season==2&phase==1' },
      ],
    });
    expect(judgeSkill(s, race, 3)).toMatchObject({ verdict: 'ok', matches: 2 });
    expect(judgeSkill(s, race, 2)).toMatchObject({ verdict: 'dynamic', matches: 1 });
  });
  it('조건 데이터 없음은 확인 필요', () => {
    expect(judgeSkill(sk('', { conditionGroups: [] }), race, 2)).toMatchObject({
      verdict: 'dynamic',
      reason: 'no-data',
    });
  });

  describe('다른 분기가 먼저 발동해야 하는 분기(D44)', () => {
    const FOLLOWS = 'is_activate_other_skill_detail==1&phase>=2';
    const judge = (...conditions: string[]) =>
      judgeSkill(
        sk('', { conditionGroups: conditions.map((c) => ({ precondition: '', condition: c })) }),
        race,
        2,
      );
    it('먼저 발동할 분기가 모두 맞지 않으면 불일치', () => {
      expect(judge('ground_type==2&phase==1', FOLLOWS)).toEqual({
        verdict: 'ng',
        reason: 'mismatch',
        matches: 0,
        unknownKeys: [],
      });
      expect(judge('ground_type==2', 'rotation==2', FOLLOWS).verdict).toBe('ng');
      // 순서는 상관없다
      expect(judge(FOLLOWS, 'ground_type==2').verdict).toBe('ng');
    });
    it('하나라도 살아 있으면 전처럼 판정한다', () => {
      expect(judge('ground_type==1&phase==1', FOLLOWS).verdict).toBe('dynamic');
      expect(judge('ground_type==2', 'rotation==1', FOLLOWS).verdict).toBe('ok');
    });
    it('대회에서 정하지 않은 조건 때문에 모르면 불일치로 보지 않는다', () => {
      expect(judge('weather==3', FOLLOWS).verdict).toBe('dynamic');
    });
    it('사전 조건에 있어도 같다', () => {
      const conditionGroups = [
        { precondition: '', condition: 'ground_type==2' },
        { precondition: 'is_activate_other_skill_detail==1', condition: 'phase>=2' },
      ];
      expect(judgeSkill(sk('', { conditionGroups }), race, 2).verdict).toBe('ng');
    });
    it('먼저 발동할 분기가 데이터에 없으면 판단하지 않는다', () => {
      expect(judge(FOLLOWS).verdict).toBe('dynamic');
    });
  });
});
