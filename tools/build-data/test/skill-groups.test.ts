/** 원본보다 새로운 한국 서버의 조건·시간·효과(D356, D358) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SkillDetailsFile, SkillIndexFile } from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { changedGroups, koreanGroups } from '../src/collect/skill-groups';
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

describe('collect skill-groups', () => {
  const group = (condition: string, value = 1500) => ({
    base_time: 24000,
    condition,
    effects: [{ type: 27, value }],
  });
  const groups = koreanGroups([
    {
      id: 1,
      condition_groups: [group('order==1')],
      gene_version: { id: 9001, condition_groups: [group('order==2')] },
      loc: {
        ko: {
          condition_groups: [{ ...group('order==3'), precondition: 'phase==1' }],
          gene_version: { condition_groups: [group('order==4')] },
        },
      },
    },
    { id: 2, condition_groups: [group('order==5')] },
  ]);

  it('한국판 값이 있으면 그것을, 없으면 공통 값을 쓴다(계승 스킬도)', () => {
    const of = (id: string) => groups.get(id)!.map((g) => [g.precondition, g.condition]);
    expect(of('1')).toEqual([['phase==1', 'order==3']]);
    expect(of('9001')).toEqual([['', 'order==4']]);
    expect(of('2')).toEqual([['', 'order==5']]);
  });
  it('값이 다른 스킬만 새 값으로 돌려준다. 출처에 없는 스킬은 넘어간다', () => {
    const old = koreanGroups([{ id: 2, condition_groups: [group('order==5', 2500)] }]).get('2')!;
    const ours = [
      { id: '1', groups: groups.get('1')! },
      { id: '2', groups: old },
      { id: '3', groups: old },
    ];
    expect(changedGroups(ours, groups)).toEqual([{ id: '2', groups: groups.get('2') }]);
  });
});

it('목록과 상세의 조건이 같다(D358 전에는 계승 스킬 61개가 달랐다)', () => {
  const { index, details } = load();
  const byId = new Map(details.map((d) => [d.id, d.groups]));
  const of = (groups: readonly { precondition: string; condition: string }[]) =>
    groups.map((g) => [g.precondition, g.condition]);
  const differ = index.filter(
    (s) => JSON.stringify(of(s.conditionGroups)) !== JSON.stringify(of(byId.get(s.id)!)),
  );
  expect(differ.map((s) => s.id)).toEqual([]);
});
