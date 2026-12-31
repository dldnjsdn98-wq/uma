/** 게임 화면과 다른 줄 보정(D212·D213·D339) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TrainingEventsCommonFile, TrainingEventsFile } from '@uma/schema/data';
import { normalizeEvents } from '../src/collect/inven/normalize';
import { applyLineOverrides, type LineOverride } from '../src/collect/inven/overrides';
import { GENERATED } from '../src/paths';
import { readJson } from '../src/util';

const choice = (word: string, ...lines: string[]) =>
  `<div class="word">${word}</div><div class="reward">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`;
const CONDITION = choice('(이벤트 발생 조건)', '체력+10');
const event = {
  name: '② 외출',
  content: [
    CONDITION,
    choice('가자', '체력+10', '<a data-uma-skill-code="1">질주</a> 힌트 LV+3'),
    choice('쉬자', '체력+10'),
  ],
};
const override = (over: Partial<LineOverride>): LineOverride => ({
  kind: 'support',
  ownerIds: ['30241'],
  event: '외출',
  replace: [{ from: '체력+10', to: ['체력+5~7'] }],
  source: '게임 화면',
  reason: 'test',
  checkedAt: '2026-12-27',
  ...over,
});
const apply = (o: LineOverride, kind: LineOverride['kind'] = 'support', id = '30241') => {
  const used = new Set<LineOverride>();
  const out = applyLineOverrides([event], kind, id, [o], used);
  return { raw: out[0]!, events: normalizeEvents(out, 's', id), used: used.has(o) };
};

describe('줄 보정', () => {
  it('선택지를 정하지 않으면 모두 바꾸고, 발생 조건은 건드리지 않는다', () => {
    const r = apply(override({}));
    expect(r.events[0]!.choices.map((c) => c.outcomes[0]!.rewards[0])).toEqual([
      { type: 'energy', value: 5, max: 7 },
      { type: 'energy', value: 5, max: 7 },
    ]);
    expect(r.raw.content[0]).toBe(CONDITION);
    expect(r.used).toBe(true);
  });

  it('선택지 하나만 바꾸고, 한 줄을 여러 줄(갈래)로 나누고, 문구와 스킬도 고친다', () => {
    const r = apply(
      override({
        choice: 0,
        replace: [
          { from: '가자', to: ['가자!'] },
          { from: '체력+10', to: ['체력+5', '또는', '체력+8'] },
          { from: '질주 힌트 LV+3', to: ['질주{1} 힌트 LV+1'] },
        ],
      }),
    );
    const [first, second] = r.events[0]!.choices;
    expect(first!.label).toBe('가자!');
    expect(first!.outcomes).toEqual([
      { when: null, rewards: [{ type: 'energy', value: 5 }], raw: [] },
      {
        when: '또는',
        rewards: [
          { type: 'energy', value: 8 },
          { type: 'skillHint', skillId: '1', nameKo: '질주', hintLv: 1 },
        ],
        raw: [],
      },
    ]);
    expect(second!.outcomes[0]!.rewards).toEqual([{ type: 'energy', value: 10 }]);
  });

  it('인벤 줄이 하나라도 달라졌으면 그대로 두고 적용하지 않은 것으로 남긴다', () => {
    const replace = [
      { from: '체력+10', to: ['체력+5'] },
      { from: '없는 줄', to: ['x'] },
    ];
    for (const o of [override({ replace }), override({ ownerIds: ['1'] })]) {
      const r = apply(o);
      expect(r.raw).toEqual(event);
      expect(r.used).toBe(false);
    }
  });

  it('공통 이벤트 보정은 육성마 상세에 든 같은 이벤트에도 적용한다', () => {
    const common = override({ kind: 'common', ownerIds: ['0'] });
    expect(apply(common, 'common', '0').used).toBe(true);
    expect(apply(common, 'chara', '100101').used).toBe(true);
    expect(apply(common, 'support', '30241').used).toBe(false);
  });
});

describe('생성 데이터', () => {
  const file = (id: string) =>
    readJson<TrainingEventsFile>(path.join(GENERATED, `events/support/${id}.json`)).items;
  const rewards = (name: string, type: string) =>
    file('30241')
      .find((e) => e.nameKo === name)!
      .choices.map((c) => {
        const r = c.outcomes[0]!.rewards.find((x) => x.type === type)!;
        return 'value' in r && r.type !== 'scenario' ? [r.value, r.max ?? r.value] : null;
      });

  it('30241의 외출은 게임에서 본 값을 범위의 높은 쪽으로 둔다', () => {
    const energy = {
      '전설의 휴일 : 스피드 심볼리': 45,
      '전설의 휴일 : 세인트 라이트': 32,
      '전설의 휴일 : 하이세이코': 45,
      '…새로운 우정에, 건배': 52,
    };
    for (const [name, high] of Object.entries(energy))
      expect(rewards(name, 'energy')[0]![1], name).toBe(high);
    expect(rewards('그 시절과 지금을 이어서', 'energy').map((r) => r![1])).toEqual([32, 32, 32]);
    expect(rewards('전설의 휴일 : 스피드 심볼리', 'skillPt')).toEqual([[11, 12]]);
    // 게임에서 보지 못한 것은 원문 그대로다
    expect(rewards('전설의 휴일 : 하이세이코', 'skillPt')).toEqual([[34, 36]]);
  });

  it('추가 자율 트레이닝의 첫째 선택지는 두 갈래이고 직전에 한 트레이닝의 스탯과 우정도는 둘 다 받는다', () => {
    const common = readJson<TrainingEventsCommonFile>(path.join(GENERATED, 'events/common.json'));
    const both = [
      { type: 'energy', value: -5 },
      { type: 'stat', stat: 'lastTrained', value: 5 },
      { type: 'bond', target: '아키카와 이사장', value: 5 },
    ];
    const e = common.items.find((x) => x.nameKo === '추가 자율 트레이닝')!;
    expect(e.id).toBe('g0-dd4217ec');
    expect(e.choices[0]!.outcomes).toEqual([
      { when: null, rewards: both, raw: [] },
      {
        when: '또는',
        rewards: [
          ...both,
          { type: 'status', nameKo: '상태 이상', gain: false, count: 1, random: true },
        ],
        raw: [],
      },
    ]);
  });

  it('30186의 선택지 문구는 게임 표기다(D485)', () => {
    const e = file('30186').find((x) => x.nameKo === '강한 그릇에 강한 마음')!;
    expect(e.id).toBe('s30186-ad30dd59');
    expect(e.choices.map((c) => c.label)).toEqual([
      '싸움으로 번지지 않아서 다행이야…',
      '자제력이 대단한걸',
    ]);
  });

  it('몸조심!은 갈래마다 받는 것이 다르다(D401)', () => {
    const common = readJson<TrainingEventsCommonFile>(path.join(GENERATED, 'events/common.json'));
    const lose = (value: number) => [
      { type: 'mood', value: -1 },
      { type: 'stat', stat: 'lastTrained', value },
    ];
    const status = (nameKo: string) => ({ type: 'status', nameKo, gain: true });
    const e = common.items.find((x) => x.nameKo === '몸조심!')!;
    expect(e.id).toBe('g0-aa3d1b35');
    expect(e.choices.map((c) => c.outcomes.map((o) => [o.when, o.rewards, o.raw]))).toEqual([
      [
        [null, lose(-5), []],
        ['또는', [...lose(-5), status('훈련 미숙')], []],
      ],
      [
        [null, lose(-10), []],
        ['또는', [...lose(-10), status('훈련 미숙')], []],
        ['또는', [status('훈련 능숙○')], []],
      ],
    ]);
  });

  it.each(['10104', '30188'])('%s의 둘째 선택지도 시나리오 링크 때만 레벨이 오른다', (id) => {
    const e = file(id).find((x) => x.nameKo === '당신의 마음에도 빛을')!;
    expect(e.choices.map((c) => c.outcomes.map((o) => [o.when, o.raw]))).toEqual([
      [
        [null, []],
        ['시나리오 링크 시', ['모든 경기 Lv+1']],
      ],
      [
        [null, []],
        ['시나리오 링크 시', ['모든 경기 Lv+1']],
      ],
    ]);
  });
});
