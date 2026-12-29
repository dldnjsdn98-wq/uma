import { describe, expect, it } from 'vitest';
import { createNameDictionary, factorKey } from '@uma/capture';
import catalog from '../../../data/generated/factor-catalog.json' with { type: 'json' };
import details from '../../../data/generated/factor-details.json' with { type: 'json' };
import index from '../../../data/generated/skills/index.json' with { type: 'json' };
import { factorNamesOf } from './live-dictionaries.ts';

const races = createNameDictionary(factorNamesOf(index.items, catalog));
const all = createNameDictionary(factorNamesOf(index.items, catalog, details.items));
const plain = createNameDictionary(factorNamesOf(index.items, { ...catalog, raceNames: [] }));
const onlyRaces = createNameDictionary([
  ...catalog.raceNames,
  ...details.items.filter((f) => f.kind === 'race' && f.localized).map((f) => f.name),
]);

describe('인자 이름 사전에 레이스 이름을 더함(FAC-11)', () => {
  it('레이스 이름은 그대로 읽힌다', () => {
    for (const name of catalog.raceNames)
      expect(races.correct(name)).toMatchObject({ similarity: 1, ambiguous: false });
  });

  it('게임이 줄여 쓰는 레이스 이름을 안다. 빈칸이 없어도 같다(D392)', () => {
    for (const name of [
      '페브러리 S',
      '스프린터스 S',
      '호프풀 S',
      '아사히배 FS',
      '한신 JF',
      '마일 CS',
    ])
      for (const raw of [name, name.replace(' ', '')])
        expect(all.correct(raw), raw).toEqual({ name, similarity: 1, ambiguous: false });
    // 효과 데이터와 빈칸만 다른 이름은 하나로 둔다
    expect(all.correct('텐노상(봄)')).toMatchObject({ name: '텐노상(봄)', ambiguous: false });
  });

  it('스킬·특수 인자 이름은 한 글자를 빠뜨리거나 잘못 읽어도 레이스 이름으로 바뀌지 않는다', () => {
    const names = factorNamesOf(
      index.items.filter((s) => s.factorEligible || s.inherited),
      { ...catalog, raceNames: [] },
    );
    const changed: string[] = [];
    for (const name of names)
      for (let i = 0; i < name.length; i++)
        for (const raw of [
          name.slice(0, i) + name.slice(i + 1),
          `${name.slice(0, i)}빼${name.slice(i + 1)}`,
        ]) {
          // 레이스 이름과 비슷하지 않으면 바뀔 수 없다(전체 사전을 두 번 훑는 시간을 아낀다)
          if (!onlyRaces.correct(raw)) continue;
          const before = plain.correct(raw);
          const after = all.correct(raw);
          // 전에 맞게 고치던 것만 본다
          if (
            before?.name === name &&
            (after?.name !== name || after.ambiguous !== before.ambiguous)
          )
            changed.push(`${name}: ${raw} → ${after?.name}`);
        }
    expect(changed).toEqual([]);
  });
});

describe('이름 끝의 ○(D400)', () => {
  const circles = details.items.filter((f) => f.localized && f.name.endsWith('○'));

  it('놓치거나 다른 글자로 읽어도 그 인자다. 앞이 같은 더 긴 이름이나 ◎로 가지 않는다', () => {
    expect(circles.length).toBeGreaterThan(50);
    // 자료끼리 빈칸만 다른 이름이 있다(눈 오는 날○)
    const wrong = circles.flatMap(({ name }) =>
      ['', '이', 'ㅇ', '〇', 'O', '0', '()', '<:'].flatMap((mark) => {
        const got = all.correct(name.slice(0, -1) + mark);
        const right = got && !got.ambiguous && factorKey(got.name) === factorKey(name);
        return right
          ? []
          : [`${name.slice(0, -1)}${mark} → ${got?.name}${got?.ambiguous ? '?' : ''}`];
      }),
    );
    expect(wrong).toEqual([]);
  });

  it('각성은 그대로 각성이다', () => {
    for (const { name } of details.items.filter((f) => f.localized && f.name.endsWith('각성')))
      for (const raw of [name, name.replace(/ /g, ''), name.replace('각성', '각싱')])
        expect(all.correct(raw), raw).toMatchObject({ name, ambiguous: false });
  });

  it('효과 데이터의 인자에는 ◎와 ×가 없다: 사전에서 뺀 까닭', () => {
    expect(details.items.filter((f) => /[◎×]$/.test(f.name))).toEqual([]);
  });
});

describe('시나리오 인자 이름', () => {
  it('비슷한 이름끼리 가려 읽는다', () => {
    for (const [raw, name] of [
      ['풍식제 시나리오-당근', '풍식제 시나리오・당근'],
      ['품식제 시나리오 · 마늘', '풍식제 시나리오・마늘'],
      ['품식제 시나리오-딸기', '풍식제 시나리오・딸기'],
    ] as const)
      expect(all.correct(raw)).toMatchObject({ name, ambiguous: false });
  });

  it('다른 인자를 읽는 결과는 바뀌지 않는다', () => {
    const names = [...catalog.raceNames, ...index.items.map((s) => s.name)];
    for (const name of names) expect(all.correct(name)).toEqual(races.correct(name));
  });
});
