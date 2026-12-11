/**
 * 가계도 트리 인덱스(이진 힙 0~30). #0 최종 주자, #1·#2 부모, #3~#6 조부모, #7~#14 증조부, #15~#30 현조부.
 * 노드 i의 부모(계승원)는 2i+1, 2i+2이고, i를 계승원으로 쓰는 육성 대상은 floor((i-1)/2)다.
 */
import type { CardAptitudes } from '@uma/schema/data';

export const MAX_INDEX = 30;
export const TREE_SIZE = 31;

/** 가계도 계산에 필요한 카드 정보(@uma/schema Card가 그대로 맞는다) */
export interface LineageCard {
  id: string;
  characterId: string;
  aptitudes: CardAptitudes;
}

export const depthOf = (i: number) => Math.floor(Math.log2(i + 1));
export const parentsOf = (i: number): [number, number] => [i * 2 + 1, i * 2 + 2];
/** i를 계승원으로 쓰는 육성 대상(#0이면 -1) */
export const childOf = (i: number) => (i <= 0 ? -1 : Math.floor((i - 1) / 2));
/** 형제 칸(같은 육성의 다른 부모) */
export const siblingOf = (i: number) => (i <= 0 ? -1 : i % 2 ? i + 1 : i - 1);

/** 육성 i의 계승원: 부모 2명 + 조부모 4명(존재하는 인덱스만) */
export function sixSources(i: number): number[] {
  const a = i * 2 + 1;
  const b = a + 1;
  return [a, b, a * 2 + 1, a * 2 + 2, b * 2 + 1, b * 2 + 2].filter((x) => x <= MAX_INDEX);
}

/** root를 포함한 하위 계통 인덱스(깊이 우선) */
export function branchIndices(root: number, max = MAX_INDEX): number[] {
  const out: number[] = [];
  const visit = (i: number) => {
    if (i > max) return;
    out.push(i);
    visit(i * 2 + 1);
    visit(i * 2 + 2);
  };
  visit(root);
  return out;
}

/** i가 a의 하위 계통인지(같으면 true) */
export function isInBranch(i: number, a: number): boolean {
  while (i > a) i = childOf(i);
  return i === a;
}

/** i의 아래쪽(육성 대상 방향) 칸 중 pred를 만족하는 칸이 있는지(자기 자신 제외, #0 포함) */
export function hasAncestor(i: number, pred: (j: number) => boolean): boolean {
  for (let j = childOf(i); j >= 0; j = childOf(j)) if (pred(j)) return true;
  return false;
}

/** 부모·조부모 6칸의 계통: 1 = {1,3,4}, 2 = {2,5,6} */
export function branchOf(i: number): 1 | 2 | null {
  if (i === 1 || i === 3 || i === 4) return 1;
  if (i === 2 || i === 5 || i === 6) return 2;
  return null;
}
export const BRANCH_SLOTS: Readonly<Record<1 | 2, readonly number[]>> = {
  1: [1, 3, 4],
  2: [2, 5, 6],
};

/** 세대 이름 키 */
export type Generation = 'runner' | 'parent' | 'grandparent' | 'great' | 'great2';
export const GENERATIONS: readonly Generation[] = [
  'runner',
  'parent',
  'grandparent',
  'great',
  'great2',
];
export const generationOf = (i: number): Generation => GENERATIONS[depthOf(i)]!;

/** 화면용 위치 이름: 부모 1, 조부모 1-2 … */
export function slotPath(i: number): string {
  if (i === 0) return '';
  const path: number[] = [];
  while (i > 0) {
    path.unshift(i % 2 ? 1 : 2);
    i = childOf(i);
  }
  return path.join('-');
}
