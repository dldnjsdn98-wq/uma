import { beforeAll, describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { buildJamoNames, type JamoNames } from './jamo.ts';

describe('자모로 찾기', () => {
  const { nearest } = buildJamoNames(['톱 러너', '톱기어', '코너 가속○', '코너 가속×', 'Zone']);

  it('글자마다 자모 하나까지 틀린 이름을 찾는다', () => {
    expect(nearest('톰 러녀')).toBe('톱 러너');
    expect(nearest('톱러너')).toBe('톱 러너');
    expect(nearest('토기어')).toBe('톱기어');
  });

  it('한 글자가 더 틀렸거나, 너무 많이 틀렸거나, 글자 수가 다르면 찾지 않는다', () => {
    for (const text of ['톰 러', '봄 러너', '돔 더녀', '아무 글자', 'Zonk', ''])
      expect(nearest(text), text).toBeNull();
  });

  it('등급 기호가 다르거나 없으면 찾지 않는다', () => {
    expect(nearest('코너 가속')).toBeNull();
    expect(nearest('코너 가속◎')).toBeNull();
    expect(nearest('코너 가손○')).toBeNull(); // ×와 두 자모밖에 차이 나지 않는다
  });
});

describe('실제 스킬 이름 전체', () => {
  let names: string[];
  let jamo: JamoNames;
  beforeAll(async () => {
    const { items } = await createDataClient({ fetchJson: readFromDirectory() }).load('skillIndex');
    names = [...new Set(items.filter((s) => s.localized).map((s) => s.name))];
    jamo = buildJamoNames(names);
  });

  /** 글자 인식이 바꿔 읽기 쉬운 자모(첫소리 19, 가운뎃소리 21, 끝소리 28 안의 번호) */
  const LOOKALIKE: readonly (readonly (readonly number[])[])[] = [
    // ㄱㅋㄲ, ㄷㅌㄸ, ㅂㅁㅍ, ㅅㅈㅊㅆ, ㅇㅎ, ㄴㄹ
    [
      [0, 15, 1],
      [3, 16, 4],
      [7, 6, 17],
      [9, 12, 14, 10],
      [11, 18],
      [2, 5],
    ],
    // ㅏㅑㅣ, ㅓㅕㅣ, ㅗㅛㅡ, ㅜㅠㅡ, ㅐㅔ, ㅒㅖ
    [
      [0, 2, 20],
      [4, 6, 20],
      [8, 12, 18],
      [13, 17, 18],
      [1, 5],
      [3, 7],
    ],
    // 없음ㄴㅇ, ㄱㅋ, ㄴㄹㅁ, ㅂㅁ, ㅅㅈㅊㅆ, ㅇㅁ
    [
      [0, 4, 21],
      [1, 24],
      [4, 8, 16],
      [17, 16],
      [19, 22, 23, 20],
      [21, 16],
    ],
  ];
  /** 한 글자에서 자모 하나를 닮은 것으로 바꾼 글자들 */
  function misread(letter: string): string[] {
    const code = letter.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return [];
    const parts = [Math.floor(code / 588), Math.floor((code % 588) / 28), code % 28];
    return LOOKALIKE.flatMap((groups, k) => {
      const others = groups.filter((g) => g.includes(parts[k]!)).flat();
      return [...new Set(others)].flatMap((v) => {
        if (v === parts[k]) return [];
        const [a, b, c] = parts.map((p, i) => (i === k ? v : p)) as [number, number, number];
        return [String.fromCharCode(0xac00 + a * 588 + b * 28 + c)];
      });
    });
  }
  const swap = (name: string, at: number, letter: string) =>
    [...name].map((c, i) => (i === at ? letter : c)).join('');

  const count = (name: string) => [...name].filter((c) => c.trim()).length;

  // 길이와 관계없이 모든 이름(한 글자)과 네 글자까지의 이름(두 글자)을 한 번 재어 틀린 것이 없었다(2026-12-24).
  // 여기서는 다른 이름에 붙기 쉬운 짧은 이름만 본다
  it('네 글자까지의 이름은 한 글자를 잘못 읽어도 다른 스킬이 되지 않는다', () => {
    let found = 0;
    const wrong: string[] = [];
    for (const name of names.filter((n) => count(n) <= 4))
      for (const [i, letter] of [...name].entries())
        for (const other of misread(letter)) {
          const text = swap(name, i, other);
          const hit = jamo.nearest(text);
          if (hit === name) found++;
          else if (hit && hit !== text) wrong.push(`${text}: ${name} → ${hit}`);
        }
    expect(wrong).toEqual([]);
    expect(found).toBeGreaterThan(0);
  }, 60_000);

  it('세 글자까지의 이름은 두 글자를 잘못 읽어도 다른 스킬이 되지 않는다', () => {
    const wrong: string[] = [];
    for (const name of names.filter((n) => count(n) <= 3)) {
      const letters = [...name];
      for (let i = 0; i < letters.length; i++)
        for (let j = i + 1; j < letters.length; j++)
          for (const a of misread(letters[i]!))
            for (const b of misread(letters[j]!)) {
              const text = swap(swap(name, i, a), j, b);
              const hit = jamo.nearest(text);
              if (hit && hit !== name && hit !== text) wrong.push(`${text}: ${name} → ${hit}`);
            }
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it('서로 닮은 이름의 가운데를 읽으면 어느 쪽으로도 정하지 않는다', () => {
    expect(names).toEqual(expect.arrayContaining(['자전일섬', '사진일섬']));
    expect(jamo.nearest('사전일섬')).toBeNull();
    expect(jamo.nearest('자진일섬')).toBeNull();
  });
});
