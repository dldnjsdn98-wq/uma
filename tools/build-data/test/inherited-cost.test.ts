/** 계승 스킬의 비용과 이름 대조(D189 '계속 계속 반짝여서') */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSkillIndex } from '@uma/domain/skills';
import { buildSkillDictionary } from '@uma/domain/training';
import type { SkillIndexFile } from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { readJson } from '../src/util';

const file = readJson<SkillIndexFile>(path.join(GENERATED, 'skills/index.json'));
const inherited = file.items.filter((s) => s.inherited);

describe('계승 스킬', () => {
  it('비용은 모두 200이고, 확인하지 못한 한국 미출시 2개만 비어 있다', () => {
    const unknown = inherited.filter((s) => s.cost === null);
    expect(unknown.map((s) => s.id)).toEqual(['91101351', '91101411']);
    expect(unknown.filter((s) => s.localized)).toEqual([]);
    expect(new Set(inherited.map((s) => s.cost))).toEqual(new Set([200, null]));
  });
  it('이름으로 찾으면 고유(111091)가 아니라 배울 수 있는 계승 쪽이 나온다', () => {
    const names = buildSkillDictionary(file.items);
    expect(names.match('계속 계속 반짝여서')?.skill.id).toBe('92111091');
  });
  it('원본 등급이 6이어도 계승 스킬로 다룬다', () => {
    const index = buildSkillIndex(file);
    const odd = inherited.filter((s) => s.rarity !== 1);
    expect(odd.map((s) => [s.id, s.rarity])).toEqual([
      ['91101351', 6],
      ['91101411', 6],
      ['92111091', 6],
    ]);
    for (const s of odd) expect(index.byId(s.id)?.kind).toBe('inherited');
  });
});
