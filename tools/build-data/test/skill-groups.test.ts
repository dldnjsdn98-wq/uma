/** 원본보다 새로운 한국 서버의 발동 조건(D356) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SkillDetailsFile, SkillIndexFile } from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { applySkillGroups } from '../src/steps/skills';
import { readJson } from '../src/util';

const load = () => ({
  index: readJson<SkillIndexFile>(path.join(GENERATED, 'skills/index.json')).items,
  details: readJson<SkillDetailsFile>(path.join(GENERATED, 'skills/details.json')).items,
});

describe('skill-groups.json', () => {
  it.each(['100581', '900581'])('%s는 종반의 추월만 본다(코너·순위 조건 없음)', (id) => {
    const { index, details } = load();
    const condition = 'phase>=2&change_order_onetime<0';
    expect(index.find((s) => s.id === id)!.conditionGroups).toEqual([
      { precondition: '', condition },
    ]);
    expect(details.find((s) => s.id === id)!.groups.map((g) => g.condition)).toEqual([condition]);
  });

  it('적힌 스킬만 바꾸고, 없는 스킬이나 이미 같은 값이면 멈춘다', () => {
    const sk = load();
    const before = load();
    const groups = [
      { ...before.details[0]!.groups[0]!, precondition: 'phase>=1', condition: 'order==1' },
    ];
    const id = before.details[0]!.id;
    applySkillGroups(sk, { items: [{ id, groups }] });
    expect(sk.details[0]!.groups).toEqual(groups);
    expect(sk.index.find((s) => s.id === id)!.conditionGroups).toEqual([
      { precondition: 'phase>=1', condition: 'order==1' },
    ]);
    expect(sk.details.slice(1)).toEqual(before.details.slice(1));
    expect(() => applySkillGroups(sk, { items: [{ id, groups }] })).toThrow('원본과 같음');
    expect(() => applySkillGroups(sk, { items: [{ id: '1', groups }] })).toThrow('없는 스킬 1');
  });
});
