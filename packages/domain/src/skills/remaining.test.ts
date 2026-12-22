import { describe, expect, it } from 'vitest';
import { judgeWithContext, type ConditionContext } from '../conditions/index.ts';
import { eventRules } from '../event-rules/index.ts';
import { remainingConditions } from './remaining.ts';

const ctx: ConditionContext = { ground_type: 1, distance_type: 3, running_style: 2 };
const skill = (condition: string, precondition = '') => ({
  conditionGroups: [{ precondition, condition }],
});
const label = (condition: string, precondition?: string) =>
  remainingConditions(skill(condition, precondition), ctx)?.label ?? null;

describe('남은 조건 요약', () => {
  it.each([
    // 구간
    ['phase>=2&order<=3', '종반 발동'],
    ['phase==3', '라스트 스퍼트 발동'],
    ['phase>=1&order==1', '중반 이후 발동'],
    ['phase<=1', '중반까지 발동'],
    ['phase>=1&phase<=2', '중반~종반 발동'],
    ['phase_firsthalf_random==2', '종반 전반 발동'],
    ['is_lastspurt==1&corner==0', '라스트 스퍼트 직선 발동'],
    // 장소
    ['phase_random==1&corner!=0', '중반 코너 발동'],
    ['phase_corner_random==1', '중반 코너 발동'],
    ['corner==3&order==1', '3코너 발동'],
    ['slope==2', '내리막 발동'],
    ['straight_random==1', '직선 발동'],
    // 최종 코너·직선은 구간을 겹쳐 적지 않는다
    ['phase>=2&is_finalcorner==1&corner!=0', '최종 코너 발동'],
    ['is_finalcorner==1&corner==0', '최종 직선 발동'],
    ['is_finalcorner==1&order<=5', '최종 코너 이후 발동'],
    ['is_last_straight==1', '최종 직선 발동'],
    // 지점
    ['remain_distance>=199&remain_distance<=201', '남은 200m 발동'],
    ['remain_distance<=300', '남은 300m 이내 발동'],
    ['remain_distance>=350&remain_distance<=400', '남은 400~350m 발동'],
    ['distance_rate>=50&distance_rate<=51', '50% 지점 발동'],
    ['distance_rate>=66&distance_rate<=68', '67% 지점 발동'],
    ['distance_rate>=50', '후반 발동'],
    ['distance_rate>=40&distance_rate<=50', '40~50% 지점 발동'],
    // 구간과 지점이 함께 있으면 더 좁은 쪽
    ['phase>=2&remain_distance<=401&remain_distance>=399', '남은 400m 발동'],
    ['phase>=2&remain_distance<=600', '남은 600m 이내 발동'],
    ['phase==2&remain_distance<=600', '종반 발동'],
    ['distance_rate>=66&distance_rate<=68&remain_distance>=500', '67% 지점 발동'],
    ['distance_rate>=45&remain_distance>=1000', '45% 이후 발동'],
    // 시점이 없으면 상황이나 순위
    ['change_order_onetime<0&accumulatetime>=5', '추월했을 때'],
    ['change_order_onetime>0', '추월당했을 때'],
    ['is_badstart==0', '늦지 않게 출발했을 때'],
    ['order_rate<=50&accumulatetime>=5', '상위 50%일 때'],
    ['order_rate>=60', '하위 40%일 때'],
    ['order_rate>=40&order_rate<=80', '순위 40~80%일 때'],
    ['order>=3', '3위 이하일 때'],
    ['order<=3', '3위 이내일 때'],
    ['order==1&order_rate<=40', '1위일 때'],
    ['post_number<=3', '게이트 번호 조건'],
    ['hp_per>=30', '남은 지구력 조건'],
    ['accumulatetime>=5&behind_near_lane_time>=3', '바로 뒤 주자 지속 조건'],
    ['is_temptation==0&running_style_temptation_count_nige>=1', '흥분한 도주 수 조건'],
    ['accumulatetime>=5&some_new_key==1', '레이스 중 조건'],
    ['accumulatetime>=5', '경과 시간 조건'],
    ['some_new_key==1', '레이스 중 조건'],
    ['이상한 조건', '레이스 중 조건'],
    ['always==1', '항상 발동'],
  ])('%s → %s', (condition, expected) => {
    expect(label(condition)).toBe(expected);
  });

  it('이미 확인된 조건은 빼고, 이 레이스에서 죽은 분기는 세지 않는다', () => {
    const r = remainingConditions(
      skill('ground_type==1&phase>=2&order<=3@ground_type==2&corner!=0'),
      ctx,
    );
    expect(r).toEqual({ label: '종반 발동', details: ['구간 ≥ 종반, 순위 ≤ 3'], basis: 'race' });
  });

  it('분기가 서로 다르면 나머지 수를, 같으면 하나만', () => {
    expect(label('phase==1@corner==0')).toBe('중반 발동 외 1');
    const same = remainingConditions(skill('phase==1&order==1@phase==1&order==2'), ctx);
    expect(same?.label).toBe('중반 발동');
    expect(same?.details).toHaveLength(2);
    expect(label('corner_random==1@corner_random==2@corner_random==3')).toBe('코너 발동');
  });

  it('발동 조건에 남은 것이 없으면 사전 조건을 쓴다', () => {
    expect(label('ground_type==1', 'phase==1')).toBe('중반 발동');
    expect(label('phase>=2', 'phase==1')).toBe('종반 발동');
    expect(label('phase>=2', 'ground_type==2')).toBeNull();
  });

  it('사전 조건도 남은 조건에 적는다', () => {
    const r = remainingConditions(skill('phase>=2', 'phase==1&order==1'), ctx);
    expect(r?.details).toEqual(['사전 조건: 구간 = 중반, 순위 = 1', '구간 ≥ 종반']);
  });

  it('대회에서 정하지 않은 조건이 있으면 맞다고 하지 않는다', () => {
    const unset = { ...ctx, weather: null };
    expect(remainingConditions(skill('weather==3&phase>=2'), unset)).toMatchObject({
      label: '날씨 미확인',
      basis: 'race-unknown',
    });
    expect(remainingConditions(skill('phase>=2', 'weather==3'), unset)?.basis).toBe('race-unknown');
    expect(remainingConditions(skill('weather==3@phase>=2'), unset)?.basis).toBe('race');
    expect(remainingConditions(skill('is_dirtgrade==1'), ctx)).toMatchObject({
      label: '지방 교류 경주 미확인',
      basis: 'race-unknown',
    });
  });

  it('다른 분기가 먼저 발동해야 하는 분기만 남으면 발동한다고 적지 않는다', () => {
    const groups = (firstGround: number) => ({
      conditionGroups: [
        { precondition: '', condition: `ground_type==${firstGround}&phase==1` },
        {
          precondition: '',
          condition: 'is_activate_other_skill_detail==1&remain_distance<=200',
        },
      ],
    });
    expect(remainingConditions(groups(2), ctx)).toMatchObject({
      label: '먼저 발동할 조건 불일치',
      basis: 'blocked',
    });
    expect(remainingConditions(groups(1), ctx)).toMatchObject({
      label: '중반 발동 외 1',
      basis: 'race',
    });
  });

  it('dynamic 판정이면 데이터가 없을 때만 null이다', () => {
    const rules = eventRules({ banned: [], banPolicy: null });
    const judge = (conditionGroups: { precondition: string; condition: string }[]) =>
      judgeWithContext(
        { id: '1', name: 'x', rarity: 1, inherited: false, conditionGroups },
        ctx,
        rules,
      );
    expect(judge([]).verdict).toBe('dynamic');
    expect(remainingConditions({ conditionGroups: [] }, ctx)).toBeNull();
    const s = skill('ground_type==1', 'order==1');
    expect(judge(s.conditionGroups).verdict).toBe('dynamic');
    expect(remainingConditions(s, ctx)?.label).toBe('1위일 때');
  });
});
