import { describe, expect, it } from 'vitest';
import { EMPTY_GIMMICK_EDITS, editFromDefault, gimmickKey } from '@uma/domain/guides';
import { GIMMICK_CHOICE_MAX, ScenarioGimmicksFile } from '@uma/schema/data';
import gimmicksJson from '../../../data/generated/guides/scenario-gimmicks.json';
import { gimmickEditsSchema, gimmickEditsStore } from './store.ts';

describe('기믹 편집 저장 형식(guides.gimmickEdits v1)', () => {
  it('기본값은 빈 편집', () => {
    expect(gimmickEditsStore.defaults()).toEqual(EMPTY_GIMMICK_EDITS);
    expect(gimmickEditsSchema.safeParse(EMPTY_GIMMICK_EDITS).success).toBe(true);
  });
  it('기본 공략은 무엇이든 고쳐 저장할 수 있다. 선택지의 길이는 기본 공략과 같은 데까지다(B4g)', () => {
    const { items } = ScenarioGimmicksFile.parse(gimmicksJson);
    const edits = Object.fromEntries(items.map((g) => [gimmickKey(g), editFromDefault(g)]));
    expect(gimmickEditsSchema.safeParse({ edits, added: [] }).error?.issues).toBeUndefined();
    const long = (n: number) => {
      const choices = [{ text: '가'.repeat(n), hidden: false }];
      const edit = { ...editFromDefault(items[0]!), choices };
      return gimmickEditsSchema.safeParse({ edits: { 'mujinto/a': edit }, added: [] }).success;
    };
    expect(long(GIMMICK_CHOICE_MAX)).toBe(true);
    expect(long(GIMMICK_CHOICE_MAX + 1)).toBe(false);
  });
  it('편집·사용자 기믹을 받고, 잘못된 키·너무 긴 이유·선택 수 초과는 거부', () => {
    const edit = {
      choices: [{ text: '가', hidden: false }],
      reason: null,
      memo: '',
      base: { choices: ['가'], reason: '이유' },
    };
    const user = {
      id: 'u-1a2b',
      scenarioId: 'mujinto',
      name: '내 기믹',
      timing: { kind: 'turns', from: 1, to: 2 },
      choices: [],
      reason: '',
      memo: '',
    };
    const ok = (v: unknown) => gimmickEditsSchema.safeParse(v).success;
    expect(ok({ edits: { 'mujinto/a': edit }, added: [user] })).toBe(true);
    // 그 턴에 할 행동은 나중에 더한 선택 칸이다(위 기록에는 없다)
    const actions = [{ kind: 'training', stat: 'speed' }, { kind: 'rest' }];
    expect(
      ok({ edits: { 'mujinto/a': { ...edit, actions } }, added: [{ ...user, actions }] }),
    ).toBe(true);
    expect(ok({ edits: {}, added: [{ ...user, actions: [{ kind: 'sleep' }] }] })).toBe(false);
    expect(ok({ edits: { bad: edit }, added: [] })).toBe(false);
    expect(ok({ edits: { 'mujinto/a': { ...edit, reason: 'x'.repeat(81) } }, added: [] })).toBe(
      false,
    );
    const many = Array.from({ length: 7 }, () => ({ text: 'x', hidden: false }));
    expect(ok({ edits: {}, added: [{ ...user, choices: many }] })).toBe(false);
    expect(ok({ edits: {}, added: [{ ...user, id: 'nope' }] })).toBe(false);
  });
});
