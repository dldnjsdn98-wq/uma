/** 진화 스킬이 어느 스킬에서 바뀐 것인지(T20 완성 주자 분석) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CardsFile, SkillIndexFile } from '@uma/schema/data';
import { toSkillEvolutions } from '../src/collect/skill-evolutions';
import { GENERATED } from '../src/paths';
import { buildSkills } from '../src/steps/skills';
import { readJson } from '../src/util';

const EVOLUTION = 6;
const GOLD = 2;

describe('GameTora 진화 관계 읽기', () => {
  it('카드 진화와 시나리오 진화를 구분하고 pre_evo가 없는 스킬은 뺀다', () => {
    expect(
      toSkillEvolutions([
        { id: 407011, pre_evo: { scenario_id: 7, old: 202801 } },
        { id: 200331 },
        { id: 100101111, pre_evo: { card_id: 100101, old: 200331 } },
      ]),
    ).toEqual([
      { id: '407011', from: '202801', cardId: null, scenario: 7 },
      { id: '100101111', from: '200331', cardId: '100101', scenario: null },
    ]);
  });
  it('진화 주체가 없으면 멈춘다', () => {
    expect(() => toSkillEvolutions([{ id: 1, pre_evo: { old: 2 } }])).toThrow('진화 주체');
  });
});

describe('빌드', () => {
  const skill = (id: number) => ({ id, name: String(id), localized: true, rarity: 2, category: 0 });
  const build = (from: string) =>
    buildSkills(
      { skills: [skill(1), skill(2)] },
      { skills: [], conditionDefinitions: [] },
      { skills: [] },
      [
        { id: '2', from, cardId: '100101', scenario: null },
        { id: '3', from: '1', cardId: '100101', scenario: null },
      ],
      new Set(),
    ).index;
  it('진화 스킬에만 붙이고, 목록에 없는 진화 스킬은 넘어간다', () => {
    const [a, b] = build('1');
    expect(a).not.toHaveProperty('evolvesFrom');
    expect(b!.evolvesFrom).toEqual({ skillId: '1', cardId: '100101', scenario: null });
  });
  it('원래 스킬이 목록에 없으면 멈춘다', () => {
    expect(() => build('9')).toThrow('skill 2: 원래 스킬 9 없음');
  });
});

describe('생성 데이터', () => {
  const skills = readJson<SkillIndexFile>(path.join(GENERATED, 'skills/index.json')).items;
  const cards = readJson<CardsFile>(path.join(GENERATED, 'cards.json')).items;
  const byId = new Map(skills.map((s) => [s.id, s]));

  it('원본에 없는 3개를 뺀 모든 진화 스킬에 원래 스킬이 있다', () => {
    const missing = skills.filter((s) => s.rarity === EVOLUTION && !s.evolvesFrom);
    expect(missing.map((s) => s.id)).toEqual(['91101351', '91101411', '92111091']);
  });
  it('원래 스킬은 금색이고, 진화 스킬이 아닌 것에는 붙지 않는다', () => {
    for (const s of skills) {
      if (!s.evolvesFrom) continue;
      expect(s.rarity, s.id).toBe(EVOLUTION);
      expect(byId.get(s.evolvesFrom.skillId)?.rarity, s.id).toBe(GOLD);
    }
  });
  it('카드의 진화 스킬은 그 카드가 가진 스킬에서 바뀐다', () => {
    let n = 0;
    for (const c of cards) {
      const { unique, innate, awakening, event } = c.skills;
      const own = new Set([...unique, ...innate, ...awakening, ...event]);
      for (const id of c.skills.evolution) {
        const e = byId.get(id)?.evolvesFrom;
        expect(e?.cardId, id).toBe(c.id);
        expect(own.has(e!.skillId), id).toBe(true);
        n++;
      }
    }
    expect(n).toBeGreaterThan(600);
  });
});
