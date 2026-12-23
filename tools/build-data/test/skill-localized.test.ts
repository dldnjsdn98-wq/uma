/** 한국어 이름 확인 여부(localized): 가운뎃점·장음 부호는 일본어로 보지 않는다(D143) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CardsFile, InheritedSkillsFile, SkillIndexFile } from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { buildSkills } from '../src/steps/skills';
import { readJson } from '../src/util';

const localized = (name: string, flag = true) =>
  buildSkills(
    { skills: [{ id: 1, name, localized: flag, rarity: 1, category: 0 }] },
    { skills: [], conditionDefinitions: [] },
    { skills: [] },
    [],
  ).index[0]!.localized;

describe('이름으로 판정', () => {
  it.each(['레이스의 진수・체', '게인 힐・스페리어', 'Hop step・Get you♡', '롱ー런'])(
    '한국 서버 이름: %s',
    (name) => expect(localized(name)).toBe(true),
  );
  it.each(['春光・Bon appétit', 'ケ・ピアチェーヴォレ！', 'まばたき厳禁！', '開花', 'アプローチ'])(
    '일본어 이름: %s',
    (name) => expect(localized(name)).toBe(false),
  );
  it('원본이 미확인이면 이름과 상관없이 미확인이다', () => {
    expect(localized('한국어 명칭 미확인 · 1', false)).toBe(false);
  });
});

describe('생성 데이터', () => {
  const skills = readJson<SkillIndexFile>(path.join(GENERATED, 'skills/index.json')).items;
  const dotted = skills.filter((s) => s.localized && s.name.includes('・'));

  it('가운뎃점이 든 한국어 이름은 모두 확인된 이름이다', () => {
    const missed = skills.filter((s) => /[가-힣].*・|・.*[가-힣]/.test(s.name) && !s.localized);
    expect(missed.map((s) => s.name)).toEqual([]);
    expect(dotted).toHaveLength(58);
  });
  it('그중 카드에 딸린 스킬은 한국에 나온 카드의 것이다', () => {
    const cards = readJson<CardsFile>(path.join(GENERATED, 'cards.json')).items;
    const inherited = readJson<InheritedSkillsFile>(
      path.join(GENERATED, 'inherited-skills.json'),
    ).items;
    const released = new Set(cards.filter((c) => c.dates.krDate).map((c) => c.id));
    const owners = (id: string) => [
      ...cards.filter((c) => Object.values(c.skills).flat().includes(id)).map((c) => c.id),
      ...(inherited.find((s) => s.id === id)?.cards ?? []),
    ];
    const owned = dotted.filter((s) => owners(s.id).length > 0);
    expect(owned).toHaveLength(42);
    const unreleased = owned.filter((s) => !owners(s.id).some((c) => released.has(c)));
    expect(unreleased.map((s) => s.name)).toEqual([]);
  });
});
