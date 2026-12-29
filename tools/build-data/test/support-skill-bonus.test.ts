/** 가진 스킬의 수만큼 강해지는 고유 효과(T07·T21) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SupportSkillBonus, SupportSkillBonusFile } from '@uma/schema/data';
import { toSkillBonuses } from '../src/collect/support-skill-bonus';
import { GENERATED } from '../src/paths';
import { buildSkillBonuses, readSkillBonus } from '../src/steps/support-skill-bonus';
import { readJson } from '../src/util';

const card = (description: string, value: number | null = 3, text = '') => ({
  id: '1',
  unique: { description, effects: [{ conditionText: null, type: 3, text, value }] },
});
const TEXT = '最大3個まで速度が上がるスキルの所持数に応じて\nスピードボーナス';
const item: SupportSkillBonus = {
  supportId: '1',
  skill: 'speed',
  maxSkills: 3,
  unlockLevel: 30,
  bonus: { kind: 'speed', perSkill: 1, max: 3 },
};

it('생성 파일: 10장과 카드마다의 값', () => {
  const { items } = readJson<SupportSkillBonusFile>(
    path.join(GENERATED, 'support-skill-bonus.json'),
  );
  expect(
    items.map((x) =>
      [x.supportId, x.skill, x.maxSkills, x.unlockLevel, x.bonus.kind, x.bonus.max].join(' '),
    ),
  ).toEqual([
    '30134 speed 5 30 training 20',
    '30142 recovery 3 30 stamina 3',
    '30154 recovery 3 30 speed 3',
    '30166 speed 3 30 training 15',
    '30170 speed 3 30 speed 3',
    '30175 accel 3 30 power 3',
    '30210 speed 3 30 speed 3',
    '30223 speed 5 30 training 20',
    '30227 speed 3 30 wit 3',
    '30229 speed 3 30 wit 3',
  ]);
});

describe('효과표의 글', () => {
  it('규칙으로 읽고, 스킬을 세지 않는 글은 넘어간다', () => {
    expect(readSkillBonus(card(TEXT))).toEqual({
      skill: 'speed',
      maxSkills: 3,
      kind: 'speed',
      max: 3,
    });
    expect(readSkillBonus(card('スキルPtボーナスとヒント発生率アップ'))).toBeNull();
    expect(readSkillBonus({ id: '1', unique: null })).toBeNull();
  });
  it.each([
    ['모르는 스킬 종류', card('最大3個まで視野が広がるスキルの所持数に応じてスピードボーナス')],
    ['모르는 효과', card('最大3個まで速度が上がるスキルの所持数に応じて友情ボーナス')],
    ['다른 말투', card('所持しているスキルが多いほどスピードボーナス')],
    ['효과의 글에만 있음', card('スピードボーナス', 3, '回復スキルを所持している程上昇')],
    ['값이 없음', card(TEXT, null)],
  ])('스킬을 세는데 %s이면 실패한다', (_, c) => {
    expect(() => readSkillBonus(c)).toThrow('읽지 못한 고유 효과');
  });
});

it('두 출처가 다르거나 한쪽에만 있으면 실패한다', () => {
  expect(buildSkillBonuses([card(TEXT)], [item])).toEqual([item]);
  expect(() => buildSkillBonuses([card(TEXT)], [])).toThrow('스냅숏에 없는 카드 1');
  expect(() => buildSkillBonuses([], [item])).toThrow('글이 없음');
  expect(() => buildSkillBonuses([card(TEXT)], [{ ...item, maxSkills: 5 }])).toThrow(
    '두 출처가 다름',
  );
});

it('GameTora 고유 효과 116만 읽고, 모르는 번호는 실패한다', () => {
  const src = (value: number) => ({
    support_id: 1,
    unique: { level: 30, effects: [{ type: 116, value, value_1: 3, value_2: 1, value_3: 3 }] },
  });
  expect(toSkillBonuses([src(1), { support_id: 2, unique: null }])).toEqual([item]);
  expect(() => toSkillBonuses([src(9)])).toThrow('알 수 없는 고유 효과');
});
