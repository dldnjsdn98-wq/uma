/**
 * 위치 조건(PLN-08). 고정한 개체는 칸 또는 범위 안에서 지켜야 하고, 자동 탐색은 잠금만 보존한다.
 * 같은 의상이라도 개체(instanceId)를 구분해서 서로 다른 칸에 짝짓는다.
 */
import { isAptitudeKey, type RedFactor } from '../grades/index.ts';
import type { Draft, DraftNode } from './draft.ts';
import { LineageError } from './errors.ts';
import { BRANCH_SLOTS, branchOf, TREE_SIZE } from './tree.ts';

/** 후보 키: 카드 id, 실제 개체는 'i:<개체 id>' */
export const individualKey = (id: string) => `i:${id}`;
/** 후보 키 → 실제 개체 id(카드 키면 null) */
export const individualIdOf = (key: string) => (key.startsWith('i:') ? key.slice(2) : null);
export const nodeKey = (n: Pick<DraftNode, 'cardId' | 'individualId'>) =>
  n.individualId ? individualKey(n.individualId) : n.cardId;

export interface Constraint extends DraftNode {
  /** 매칭 키(카드 id 또는 실제 개체) */
  key: string;
}

/** 초안 검증 → 제약 목록. 잘못되면 LineageError */
export function normalizeConstraints(draft: Draft, hasCard: (id: string) => boolean): Constraint[] {
  if (draft.length > TREE_SIZE) throw new LineageError('draft-size');
  const ids = new Set<string>();
  const indices = new Set<number>();
  return draft.map((n) => {
    if (!Number.isInteger(n.index) || n.index < 0 || n.index > 30 || indices.has(n.index))
      throw new LineageError('draft-index', { index: n.index });
    indices.add(n.index);
    const mode = n.mode || 'auto';
    const instanceId = n.instanceId || `slot-${n.index}`;
    if (ids.has(instanceId)) throw new LineageError('draft-instance', { index: n.index });
    ids.add(instanceId);
    if (n.cardId && !hasCard(n.cardId)) throw new LineageError('draft-card', { index: n.index });
    if (mode !== 'auto' && !n.cardId)
      throw new LineageError('draft-mode-empty', { index: n.index });
    if ((mode === 'branch' || mode === 'include') && !branchOf(n.index))
      throw new LineageError('draft-mode-slot', { index: n.index });
    if (n.factorLocked && !validFactor(n.factor))
      throw new LineageError('draft-factor', { index: n.index });
    return { ...n, mode, instanceId, key: nodeKey(n) };
  });
}

export const validFactor = (f: RedFactor | null | undefined): f is RedFactor =>
  !!f && isAptitudeKey(f.type) && [1, 2, 3].includes(f.stars);

export function constraintDomains(n: Pick<DraftNode, 'mode' | 'index'>): readonly number[] {
  if (n.mode === 'include') return [1, 2, 3, 4, 5, 6];
  if (n.mode === 'branch') return BRANCH_SLOTS[branchOf(n.index) ?? 1];
  return [n.index];
}

/**
 * 부모·조부모 6칸의 고정 개체를 칸에 짝짓는다. keys[i] = 그 칸 후보 키(빈칸 undefined).
 * complete가 아니면 빈칸도 후보로 본다(부분 배치). 실패하면 null.
 */
export function matchConstraints(
  keys: readonly (string | null | undefined)[],
  constraints: readonly Constraint[],
  complete = false,
): Record<string, number> | null {
  const items = constraints
    .filter((n) => n.index > 0 && n.index <= 6 && n.mode !== 'auto')
    .map((n) => ({
      n,
      slots: constraintDomains(n).filter((i) => (keys[i] ? keys[i] === n.key : !complete)),
    }))
    .sort((a, b) => a.slots.length - b.slots.length);
  const used = new Set<number>();
  const matches: Record<string, number> = {};
  const visit = (k: number): boolean => {
    if (k === items.length) return true;
    const { n, slots } = items[k]!;
    for (const i of slots) {
      if (used.has(i)) continue;
      used.add(i);
      matches[n.instanceId] = i;
      if (visit(k + 1)) return true;
      used.delete(i);
      delete matches[n.instanceId];
    }
    return false;
  };
  return visit(0) ? matches : null;
}

export interface Lock {
  cardId?: string;
  key?: string;
  factor?: RedFactor;
  skills?: readonly string[];
}
export type Locks = Record<number, Lock>;

/**
 * 잠금: 매칭된 칸(없으면 원래 칸)에 개체(auto가 아니면)와 적인자(factorLocked면)를 둔다.
 * 자동 칸의 적인자 잠금은 위치에 남고, 고정 개체의 적인자 잠금은 개체를 따라간다.
 */
export function designLocks(
  constraints: readonly Constraint[],
  matches: Record<string, number> = {},
): Locks {
  const locks: Locks = {};
  for (const n of constraints) {
    if (!n.index) continue;
    if (n.mode === 'auto' && !n.factorLocked) continue;
    const i = matches[n.instanceId] ?? n.index;
    const next: Lock = {
      ...(n.mode === 'auto' ? {} : { cardId: n.cardId, key: n.key }),
      ...(n.factorLocked && n.factor ? { factor: { ...n.factor } } : {}),
    };
    const prev = locks[i];
    if (
      prev &&
      ((prev.key && next.key && prev.key !== next.key) ||
        (prev.factor &&
          next.factor &&
          (prev.factor.type !== next.factor.type || prev.factor.stars !== next.factor.stars)))
    )
      throw new LineageError('lock-conflict', { index: i });
    locks[i] = { ...prev, ...next };
  }
  return locks;
}

/** 잠금이 등록 대여 원본과 다르면 그 위치 */
export function rentalConflict(locks: Locks, rentalLocks: Locks | undefined): number | null {
  for (const [k, n] of Object.entries(locks)) {
    const r = rentalLocks?.[Number(k)];
    if (
      r &&
      ((n.cardId && n.cardId !== r.cardId) ||
        (n.factor &&
          r.factor &&
          (n.factor.type !== r.factor.type || n.factor.stars !== r.factor.stars)))
    )
      return Number(k);
  }
  return null;
}
