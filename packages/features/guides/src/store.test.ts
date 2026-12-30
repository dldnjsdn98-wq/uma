import { describe, expect, it } from 'vitest';
import { EMPTY_GIMMICK_EDITS } from '@uma/domain/guides';
import { gimmickEditsSchema, gimmickEditsStore } from './store.ts';

describe('기믹 편집 저장 형식(guides.gimmickEdits v1)', () => {
  it('기본값은 빈 편집', () => {
    expect(gimmickEditsStore.defaults()).toEqual(EMPTY_GIMMICK_EDITS);
    expect(gimmickEditsSchema.safeParse(EMPTY_GIMMICK_EDITS).success).toBe(true);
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
