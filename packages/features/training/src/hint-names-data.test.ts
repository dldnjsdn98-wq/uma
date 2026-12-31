/** 실제 스킬 사전: 힌트 문구에서 흔히 잘못 읽는 모양을 넣어도 다른 스킬로 바뀌지 않는다(D187) */
import { buildSkillDictionary, matchHintSkill } from '@uma/domain/training';
import { SkillIndexFile } from '@uma/schema/data';
import { expect, it } from 'vitest';
import raw from '../../../data/generated/skills/index.json';

const items = SkillIndexFile.parse(raw).items;
const dict = buildSkillDictionary(items);

it('모든 스킬 이름: 끝의 쉼표, 끝의 ○를 놓치거나 다르게 읽음', () => {
  const wrong: string[] = [];
  const check = (read: string, name: string) => {
    if (matchHintSkill(dict, read)?.skill.name !== name) wrong.push(`${read} ≠ ${name}`);
  };
  for (const { name, localized } of items) {
    if (!localized) continue;
    check(name, name);
    check(`${name},`, name);
    if (!name.endsWith('○')) continue;
    for (const end of ['ㅇ', '\u110b', 'O', '0', '〇', '', '이'])
      check(name.slice(0, -1) + end, name);
  }
  expect(wrong).toEqual([]);
});
