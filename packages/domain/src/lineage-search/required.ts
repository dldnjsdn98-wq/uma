/**
 * 반드시 포함할 계승기(PLN-02): 최대 6개, 그중 부모 고정 최대 2개.
 * 계승기는 그 고유기를 가진 의상(카드)이 부모·조부모 칸에 있으면 포함된 것으로 본다.
 */
import type { InheritedSkillsFile } from '@uma/schema/data';

type InheritedSkill = InheritedSkillsFile['items'][number];
import { fail, type LineageFailure } from '../lineage/errors.ts';

export const REQUIRED_MAX = 6;
export const PARENT_PIN_MAX = 2;

export interface RequiredGroup {
  id: string;
  name: string;
  /** 이 계승기를 가진 출시 의상 */
  cards: readonly string[];
  /** 직계 부모(#1·#2)에 둬야 한다 */
  parentFixed: boolean;
}

/** 계승 스킬 목록(같은 id가 originalId만 달리 여러 번 나오면 합친다) */
export function mergeInheritedSkills(items: readonly InheritedSkill[]) {
  const byId = new Map<
    string,
    { id: string; originalIds: string[]; name: string; cards: string[] }
  >();
  for (const s of items) {
    const cur = byId.get(s.id);
    if (cur) {
      if (!cur.originalIds.includes(s.originalId)) cur.originalIds.push(s.originalId);
      for (const c of s.cards) if (!cur.cards.includes(c)) cur.cards.push(c);
    } else
      byId.set(s.id, { id: s.id, originalIds: [s.originalId], name: s.name, cards: [...s.cards] });
  }
  return [...byId.values()];
}
export type InheritedChoice = ReturnType<typeof mergeInheritedSkills>[number];

export function resolveRequired(
  requiredSkills: readonly string[],
  parentPins: readonly string[],
  catalog: readonly InheritedChoice[],
  hasCard: (id: string) => boolean,
): { groups: RequiredGroup[] } | { error: LineageFailure } {
  const ids = [...new Set(requiredSkills)];
  if (ids.length > REQUIRED_MAX) return { error: fail('required-too-many') };
  const groups: RequiredGroup[] = [];
  for (const id of ids) {
    const s = catalog.find((x) => x.id === id || x.originalIds.includes(id));
    if (!s?.cards.length) return { error: fail('required-unknown', { name: id }) };
    const cards = s.cards.filter(hasCard);
    if (!cards.length) return { error: fail('required-unreleased', { name: s.name }) };
    groups.push({ id: s.id, name: s.name, cards, parentFixed: false });
  }
  const pins = [...new Set(parentPins)];
  if (pins.length > PARENT_PIN_MAX) return { error: fail('pins-too-many') };
  for (const id of pins) {
    const g = groups.find(
      (x) => x.id === id || catalog.find((c) => c.id === x.id)?.originalIds.includes(id),
    );
    if (!g) return { error: fail('pin-not-required', { name: id }) };
    g.parentFixed = true;
  }
  return { groups };
}
