/**
 * 시나리오 기믹 공략 사용자 편집(GDE-04): 저장소 쓰기. 화면만 부른다(다른 기능은 selector로 읽기만).
 */
import { createId } from '@uma/core';
import { persisted } from '@uma/runtime';
import type { GimmickEdit, UserGimmick } from '@uma/domain/guides';
import { gimmickEditsStore } from './store.ts';

export const gimmickEdits = persisted(gimmickEditsStore);

/** 기본 기믹 편집 저장 */
export const saveEdit = (key: string, edit: GimmickEdit) =>
  gimmickEdits.update((s) => ({ ...s, edits: { ...s.edits, [key]: edit } }));

/** [기본값으로]: 편집을 지운다 */
export const resetEdit = (key: string) =>
  gimmickEdits.update((s) => {
    const { [key]: _drop, ...rest } = s.edits;
    return { ...s, edits: rest };
  });

/** 사용자 기믹 추가·저장(id가 없으면 새로 만든다) */
export function saveUserGimmick(g: Omit<UserGimmick, 'id'> & { id?: string }) {
  const id =
    g.id ??
    `u-${createId()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')}`;
  return gimmickEdits.update((s) => ({
    ...s,
    added: s.added.some((x) => x.id === id)
      ? s.added.map((x) => (x.id === id ? { ...g, id } : x))
      : [...s.added, { ...g, id }],
  }));
}

export const deleteUserGimmick = (id: string) =>
  gimmickEdits.update((s) => ({ ...s, added: s.added.filter((x) => x.id !== id) }));
