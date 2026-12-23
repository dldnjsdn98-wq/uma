/** 한국어 이름 확인 여부(localized): 가운뎃점(D143), 미출시 카드의 영문 이름(D144), 인자(D145) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  CardsFile,
  FactorDetailsFile,
  InheritedSkillsFile,
  SkillIndexFile,
} from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { unreleasedCardSkills } from '../src/steps/korean-name';
import { buildFactorDetails } from '../src/steps/misc';
import { buildSkills } from '../src/steps/skills';
import { readJson } from '../src/util';

const localized = (name: string, flag = true, unreleased: string[] = []) =>
  buildSkills(
    { skills: [{ id: 1, name, localized: flag, rarity: 1, category: 0 }] },
    { skills: [], conditionDefinitions: [] },
    { skills: [] },
    [],
    new Set(unreleased),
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
  it('한글이 없는 이름은 한국에 나온 카드의 것일 때만 확인된 이름이다', () => {
    expect(localized('Road to Glory')).toBe(true);
    expect(localized('To Our Vista', true, ['1'])).toBe(false);
    expect(localized('휴양이 인도하는 기적', true, ['1'])).toBe(true);
  });
  it('인자도 같은 판정이다. 힌트 스킬이 모두 미출시 카드의 것이면 미출시로 본다', () => {
    const factor = (name: string, hintSkillIds: number[]) =>
      buildFactorDetails(
        { entries: [{ name, category: '녹인자', localized: true, hintSkillIds }] },
        new Set(['1']),
      )[0]!.localized;
    expect(factor('BC・デルマー', [2])).toBe(false);
    expect(factor('To Our Vista', [1])).toBe(false);
    expect(factor('Road to Glory', [2])).toBe(true);
    expect(factor('SMILE', [])).toBe(true);
  });
  it('미출시 카드만 가진 스킬: 한 장이라도 나왔으면 빼고, 계승도 센다', () => {
    const card = (id: string, unique: string[], krDate: string | null) => ({
      id,
      skills: { unique },
      dates: { krDate },
    });
    const cards = [card('10', ['1', '2'], null), card('11', ['2'], '2026-12-29')];
    const inherited = {
      skills: [
        { id: 91, cards: [10] },
        { id: 92, cards: [10, 11] },
      ],
    };
    expect([...unreleasedCardSkills(cards, inherited)].sort()).toEqual(['1', '91']);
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
  it('일본어 이름은 스킬에도 인자에도 확인된 이름으로 남지 않는다', () => {
    const factors = readJson<FactorDetailsFile>(path.join(GENERATED, 'factor-details.json')).items;
    const japanese = [...skills, ...factors].filter(
      (x) => x.localized && /[ぁ-ゖァ-ヺ一-龯]/.test(x.name),
    );
    expect(japanese.map((x) => x.name)).toEqual([]);
  });
  it('미출시 카드의 영문 이름은 미확인, 나온 카드의 영문 이름은 확인', () => {
    const byName = (name: string) => skills.filter((s) => s.name === name).map((s) => s.localized);
    expect(byName('To Our Vista')).toEqual([false, false]);
    expect(byName('Road to Glory')).toEqual([true, true]);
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
