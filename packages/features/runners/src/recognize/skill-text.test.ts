import { beforeAll, describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import { buildSkillDictionary } from '@uma/domain/training';
import { ownSkills, readSkillLines, splitSkillText, type SkillTextContext } from './skill-text.ts';

let index: SkillIndex;
let ctx: SkillTextContext;
beforeAll(async () => {
  const client = createDataClient({ fetchJson: readFromDirectory() });
  index = buildSkillIndex(await client.load('skillIndex'), await client.load('skillDetails'));
  ctx = {
    index,
    names: buildSkillDictionary(index.all.filter((s) => s.localized)),
    uniqueIds: [],
  };
});
const read = (text: string, uniqueIds: string[] = []) =>
  readSkillLines(splitSkillText(text, ctx.names), { ...ctx, uniqueIds });

describe('글자 → 스킬', () => {
  it('줄과 쉼표로 나누고 기호와 레벨을 뗀다. 중복은 한 번만', () => {
    const r = read('충동\n- 천부적인 재능, 정점을 향해\n\n충동 Lv.4');
    expect(r.exact).toEqual(['203781', '203831', '203832']);
    expect(r).toMatchObject({ guess: [], unknown: [] });
  });

  it('가운뎃점을 붙임표나 다른 점으로 읽어도 같은 스킬이다', () => {
    const id = index.all.find((s) => s.name === '레이스의 진수・체')!.id;
    for (const text of ['레이스의 진수・체', '레이스의 진수·체', '레이스의 진수-체'])
      expect(read(text).exact).toEqual([id]);
  });

  it('이름에 쉼표가 든 스킬은 나누지 않는다', () => {
    const skill = index.all.find((s) => s.name === '레디, 땅!')!;
    expect(read('레디, 땅!').exact).toEqual([skill.id]);
  });

  it('◎와 ○를 구분한다', () => {
    const name = (id: string) => index.byId(id)!.name;
    const [double, circle] = ['◎', '○'].map((x) => read(`선입 코너${x}`).exact[0]!);
    expect([name(double!), name(circle!)]).toEqual(['선입 코너◎', '선입 코너○']);
    // 글자 인식은 ○를 자음 ㅇ으로 읽는다
    expect(read('선입 코너ㅇ').exact).toEqual([circle]);
  });

  it('이름 가운데의 ×는 x로 읽어도 같은 스킬이고, 끝의 기호와 영문 이름의 x는 그대로다', () => {
    const name = (text: string) => read(text).exact.map((id) => index.byId(id)!.name);
    for (const text of ['앵글링×스키밍', '앵글링x스키밍', '앵글링X스키밍', '앵글링 x 스키밍'])
      expect(name(text)).toEqual(['앵글링×스키밍']);
    expect(name('커팅xDRIVE!')).toEqual(['커팅×DRIVE!']);
    for (const same of ['플랜 X', '액셀X', 'Presents from X', '선입 코너○', '선입 코너◎'])
      expect(name(same)).toEqual([same]);
    expect(name('코너 가속x')).toEqual(['코너 가속×']);
  });

  it('사전의 모든 이름이 ×를 x로 읽어도 다른 이름과 같아지지 않는다', () => {
    const dictionary = buildSkillDictionary(index.all);
    const names = [...new Set(index.all.map((s) => s.name))];
    const middle = names.filter((n) => /×(?!$)/.test(n));
    expect(middle.length).toBeGreaterThan(0);
    // 두 이름의 키가 같아지면 한쪽이 다른 이름으로 나온다
    const wrong = names.flatMap((n) =>
      [n, n.replaceAll(/×(?!$)/g, 'x'), n.replaceAll(/×(?!$)/g, 'X')].flatMap((read) => {
        const hit = dictionary.match(read);
        return hit?.score === 1 && hit.skill.name === n ? [] : [`${read} → ${hit?.skill.name}`];
      }),
    );
    expect(wrong).toEqual([]);
  });

  it('이름이 같으면 그 주자의 본체 고유, 다른 주자면 계승으로 본다', () => {
    const own = read('스칼렛 릴리의 고양', ['100971']).exact;
    const other = read('스칼렛 릴리의 고양').exact;
    expect(own).toEqual(['100971']);
    expect(index.byId(other[0]!)).toMatchObject({ inherited: true, parents: ['100971'] });
  });

  it('카드를 모르고 읽은 뒤 카드를 정해도 그 카드를 알고 읽은 것과 같다', () => {
    const text = '스칼렛 릴리의 고양\n충동\n스칼렛 릴리의 고앙';
    for (const uniqueIds of [['100971'], ['100011'], []])
      expect(ownSkills(read(text), { index, uniqueIds })).toEqual(read(text, uniqueIds));
  });

  it('글자마다 자모 하나씩 틀린 이름은 비슷한 스킬로 알리고 넣지 않는다', () => {
    const r = read('톰 러녀');
    expect(r).toMatchObject({ exact: [], unknown: [] });
    expect(r.guess.map((g) => index.byId(g.skillId)!.name)).toEqual(['톱 러너']);
  });

  it('비슷한 이름은 넣지 않고 따로 알린다', () => {
    const r = read('천부적인 재눙\n아무 글자나 적은 줄');
    expect(r.exact).toEqual([]);
    expect(r.guess).toEqual([{ skillId: '203831', raw: '천부적인 재눙' }]);
    expect(r.unknown).toEqual(['아무 글자나 적은 줄']);
  });
});
