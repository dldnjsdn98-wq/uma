/** 시나리오가 주는 흰 스킬 표(T12b FAC-12) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CardsFile, ScenarioSkillsFile, SkillIndexFile } from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { readJson } from '../src/util';

const read = <T>(f: string) => readJson<T>(path.join(GENERATED, f));
const { items, meta } = read<ScenarioSkillsFile>('scenario-skills.json');
const skills = read<SkillIndexFile>('skills/index.json').items;
const byId = new Map(skills.map((s) => [s.id, s]));
const scenarioOf = (name: string) =>
  items.find((x) => byId.get(x.skillId)?.name === name)?.scenarioId;

describe('시나리오 스킬', () => {
  it('확인한 대표 스킬의 시나리오', () => {
    expect(scenarioOf('아오하루 점화・속')).toBe('aoharu');
    expect(scenarioOf('기라성')).toBe('climax');
    expect(scenarioOf('꿈꾸는 도중')).toBe('grand-live');
    expect(scenarioOf('햇살의 가호')).toBe('grand-masters');
  });
  it('흰 스킬이고, 상위 스킬이 있으면 금색이며 서로 이어진다', () => {
    const upper = items.map(({ skillId }) => {
      const s = byId.get(skillId)!;
      expect(s.rarity, s.name).toBe(1);
      return s.versions.map((id) => {
        expect(byId.get(id)!.rarity, s.name).toBe(2);
        expect(byId.get(id)!.versions, s.name).toContain(skillId);
        return id;
      });
    });
    expect(upper.filter((u) => u.length === 0)).toEqual([]);
  });
  it('육성마가 가진 스킬이 아니다', () => {
    const own = new Set(
      read<CardsFile>('cards.json').items.flatMap((c) => Object.values(c.skills).flat()),
    );
    expect(items.filter((x) => own.has(x.skillId))).toEqual([]);
  });
  it('모든 출처를 쓰고, 확인한 날이 있다', () => {
    const used = new Set(items.flatMap((x) => x.evidence));
    expect(meta.sources.filter((s) => !used.has(s.name) || !s.checkedAt)).toEqual([]);
  });
  it('직접 확인하지 못했거나 시나리오가 주는 것이 아닌 스킬은 없다', () => {
    const ids = new Set(items.map((x) => x.skillId));
    // 앞만 바라보며, 레이스의 진수・속, 또렷한 생각, 애슬리트 정신·요리의 극의(시나리오 인자 계승),
    // 시대를 바꾸는 자, 트레센켄·준대제 스킬
    for (const id of [
      '210082',
      '210091',
      '202292',
      '210311',
      '210331',
      '210352',
      '210392',
      '210402',
    ])
      expect(ids.has(id), id).toBe(false);
  });
});
