import { describe, expect, it } from 'vitest';
import type { SkillDetailsFile, SkillIndexFile, SkillIndexItem } from '@uma/schema/data';
import {
  buildSkillIndex,
  describeCondition,
  describeDuration,
  describeEffect,
  describeSkillGroups,
  families,
  isEventOnly,
  guideNames,
  skillKind,
  sortSkills,
  type RankedSkill,
} from './index.ts';

const item = (id: string, o: Partial<SkillIndexItem> = {}): SkillIndexItem => ({
  id,
  name: `s${id}`,
  localized: true,
  rarity: 1,
  category: null,
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [],
  hintSupports: [],
  eventSupports: [],
  ...o,
});
const meta = { sources: [] };
const indexFile: SkillIndexFile = {
  schemaVersion: 1,
  meta,
  items: [
    item('200011', {
      name: '시계(우) 방향◎',
      versions: ['200012', '200013'],
      hintSupports: ['30001'],
    }),
    item('200012', {
      name: '시계(우) 방향○',
      versions: ['200011', '200013'],
      eventSupports: ['30001'],
    }),
    item('200013', { name: '시계(우) 방향×', versions: ['200011', '200012'] }),
    item('200014', { name: '시계 방향의 귀신', rarity: 2, versions: ['200011'] }),
    item('100011', { name: '슈팅 스타', rarity: 5 }),
    item('900011', { name: '슈팅 스타', inherited: true, parents: ['100011'] }),
  ],
} as SkillIndexFile;
const detailsFile = {
  schemaVersion: 1,
  meta,
  items: [
    {
      id: '200013',
      nameJa: null,
      description: '',
      groups: [
        {
          baseTime: -1,
          cooldown: 300000,
          precondition: '',
          condition: 'rotation==1',
          effects: [{ type: 1, value: -400000, target: null }],
        },
      ],
    },
  ],
} as SkillDetailsFile;

describe('skills index', () => {
  const idx = buildSkillIndex(indexFile, detailsFile);

  it('분류', () => {
    expect(skillKind({ rarity: 1, inherited: true })).toBe('inherited');
    expect(['200011', '200014', '100011'].map((id) => idx.byId(id)!.kind)).toEqual([
      'normal',
      'rare',
      'unique',
    ]);
    expect(skillKind({ rarity: 6, inherited: false })).toBe('evolution');
  });

  it('계열: 전이 폐쇄, 계승은 원래 고유와 같은 계열', () => {
    expect(idx.family('200013')).toEqual(['200011', '200012', '200013', '200014']);
    expect(idx.family('900011')).toEqual(['100011', '900011']);
    // 한쪽에만 적힌 연결도 묶는다
    const m = families([item('1', { versions: ['2'] }), item('2'), item('3', { versions: ['2'] })]);
    expect(m.get('3')).toEqual(['1', '2', '3']);
  });

  it('상위·하위: 금색 → ◎ → ○ → ×', () => {
    expect(idx.upper('200012')).toEqual(['200011', '200014']);
    expect(idx.lower('200012')).toEqual(['200013']);
    expect(idx.upper('200014')).toEqual([]);
    // 자료에 없는 id(D262)
    expect(idx.upper('999999')).toEqual([]);
    expect(idx.lower('999999')).toEqual([]);
  });

  it('이벤트 전용 스킬(효과가 모두 이벤트 보너스)', () => {
    const ev = (types: number[]) => ({
      groups: [
        {
          baseTime: 0,
          cooldown: null,
          precondition: '',
          condition: '',
          effects: types.map((type) => ({ type, value: 10000, target: null })),
        },
      ],
    });
    expect(isEventOnly(ev([501]))).toBe(true);
    expect(isEventOnly(ev([502, 503]))).toBe(true);
    expect(isEventOnly(ev([27, 501]))).toBe(false);
    expect(isEventOnly({ groups: [] })).toBe(false);
    expect(idx.byId('200011')!.eventOnly).toBe(false);
  });

  it('서포트 → 스킬, 해로운 효과', () => {
    expect(idx.bySupport('30001')).toEqual({ hint: ['200011'], event: ['200012'] });
    expect(idx.bySupport('없음').hint).toEqual([]);
    expect(idx.byId('200013')!.harm).toBe('penalty');
    expect(idx.byId('200011')!.harm).toBeNull();
  });
});

describe('describe', () => {
  it('효과', () => {
    expect(describeEffect({ type: 27, value: 3500, target: null })).toMatchObject({
      text: '목표 속도 +0.35m/s',
      others: false,
    });
    expect(describeEffect({ type: 9, value: -100, target: 18 })).toMatchObject({
      text: '지구력 회복 -1%',
      others: true,
    });
    expect(describeEffect({ type: 999, value: 1, target: null }).unknown).toBe(true);
  });
  it('지속시간', () => {
    expect(describeDuration(-1).text).toBe('상시');
    expect(describeDuration(0).text).toBe('즉시');
    expect(describeDuration(30000, 2200).text).toBe('3초(2200m 기준 6.6초)');
    expect(describeDuration(null).kind).toBe('unknown');
  });
  it('조건 문장', () => {
    expect(describeCondition('distance_type==3&phase>=2@always==1')).toEqual([
      '거리 = 중거리, 구간 ≥ 종반',
      '항상',
    ]);
    expect(describeCondition('')).toEqual(['조건 없음']);
    expect(describeCondition('mystery_key==1&phase>=2')).toEqual(['그 밖의 조건, 구간 ≥ 종반']);
    // 원본 단위를 읽기 쉬운 값으로: 0.1m → m, 0부터 세는 펄롱 → 번째
    expect(describeCondition('distance_diff_top_float<=25&furlong==3')).toEqual([
      '선두와 거리(m) ≤ 2.5, 펄롱 구간(약 200m) = 4번째',
    ]);
    // 숫자가 든 키도 항으로 읽는다(원문 그대로가 아니라 '키 = 값')
    expect(describeCondition('order_rate_out70_continue==1')).toEqual(['상위 70% 밖 유지 = 1']);
  });
  it('분기 묶음', () => {
    const [g] = describeSkillGroups(detailsFile.items[0]!, 2200);
    expect(g!.duration.text).toBe('상시');
    expect(g!.condition).toEqual(['회전 = 우회전']);
    expect(g!.precondition).toBeNull();
    // 재발동 간격: 지속시간과 같은 거리 보정(30초 × 2200/1000)
    expect(g!.cooldown!.text).toBe('30초(2200m 기준 66초)');
    const none = describeSkillGroups(
      {
        ...detailsFile.items[0]!,
        groups: [{ ...detailsFile.items[0]!.groups[0]!, cooldown: null }],
      },
      2200,
    );
    expect(none[0]!.cooldown).toBeNull();
  });
});

describe('rank', () => {
  const r = (
    id: string,
    verdict: RankedSkill['judgement']['verdict'],
    o: Partial<RankedSkill> = {},
  ): RankedSkill => ({
    id,
    name: id,
    rarity: 1,
    cost: 100,
    localized: true,
    required: false,
    bookmarked: false,
    guide: false,
    judgement: { verdict, reason: 'static-match', matches: 0, unknownKeys: [] },
    ...o,
  });
  it('추천순: 적합 우선, 필수 > 북마크 > 추천, 조건 수 가산 없음', () => {
    const list = [
      r('가', 'ng', { required: true }),
      r('나', 'dynamic'),
      r('다', 'ok', {
        judgement: { verdict: 'ok', reason: 'static-match', matches: 5, unknownKeys: [] },
      }),
      r('라', 'dynamic', { bookmarked: true }),
      r('마', 'ok', { guide: true }),
      r('바', 'banned'),
      r('사', 'dynamic', { required: true }),
    ];
    expect(sortSkills(list, 'recommended').map((x) => x.id)).toEqual([
      '사',
      '라',
      '마',
      '다',
      '나',
      '가',
      '바',
    ]);
  });
  it('목표 가치가 있으면 표시 플래그 다음에 가치 큰 순, 이벤트 전용은 적합이어도 뒤로', () => {
    const list = [
      r('가', 'ok', { value: 0.1 }),
      r('나', 'ok', { value: 2 }),
      r('다', 'dynamic', { value: 1 }),
      r('라', 'ok'),
      r('마', 'ok', { eventOnly: true }),
      r('바', 'ok', { value: 0, bookmarked: true }),
      r('사', 'ng', { value: 9 }),
    ];
    expect(sortSkills(list, 'recommended').map((x) => x.id)).toEqual([
      '바',
      '나',
      '다',
      '가',
      '라',
      '마',
      '사',
    ]);
  });

  it('이름·등급·Pt 정렬', () => {
    const list = [r('나', 'ok', { rarity: 1, cost: null }), r('가', 'ok', { rarity: 2, cost: 50 })];
    expect(sortSkills(list, 'name').map((x) => x.id)).toEqual(['가', '나']);
    expect(sortSkills(list, 'rarity')[0]!.id).toBe('가');
    expect(sortSkills(list, 'cost')[0]!.id).toBe('가');
  });
  it('대회 추천 이름', () => {
    expect(guideNames({ '3': ['원 찬스'] }, 3).has('원찬스')).toBe(true);
    expect(guideNames(undefined, 3).size).toBe(0);
  });
});
