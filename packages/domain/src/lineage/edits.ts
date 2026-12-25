/**
 * 트리 편집 연산(PLN-09·10, 순수 함수). 모두 새 초안을 돌려준다.
 * - 칸 이동·교환: 개체(모드·잠금·메모 포함)만 움직이고 그 아래 조상은 원래 칸에 남는다
 * - 계통 복사·교환: 하위 계통을 상대 위치로 옮긴다
 * 위치 조건은 조용히 풀지 않는다(어기면 LineageError).
 */
import type { AptitudeKey } from '../grades/index.ts';
import type { Locks } from './constraints.ts';
import { emptyNode, type Draft, type DraftNode } from './draft.ts';
import { LineageError } from './errors.ts';
import type { LineagePlan } from './plan.ts';
import type { RentalStage } from './ownership.ts';
import { branchIndices, branchOf, childOf, isInBranch } from './tree.ts';

export interface EditBase {
  rentalLocks?: Locks;
  rentalStages?: readonly RentalStage[];
}

const sortByIndex = (d: DraftNode[]) => d.sort((a, b) => a.index - b.index);

/** 등록 대여 원본 또는 대여 계통 칸인지 */
export function isRentalPosition(i: number, base: EditBase | null | undefined): boolean {
  if (base?.rentalLocks && Object.hasOwn(base.rentalLocks, i)) return true;
  return (base?.rentalStages ?? []).some((r) => isInBranch(i, r.position));
}

/** 이동이 가능한지(불가면 오류 코드). 드래그 중 미리 보기에 쓴다 */
export function moveNode(
  draft: Draft,
  source: number,
  destination: number,
  { base = null, output }: { base?: EditBase | null; output: AptitudeKey },
): DraftNode[] {
  if (![source, destination].every((i) => Number.isInteger(i) && i >= 1 && i <= 30))
    throw new LineageError('move-runner');
  if (source === destination) return draft.map((n) => ({ ...n }));
  const from = draft.find((n) => n.index === source);
  const to = draft.find((n) => n.index === destination);
  if (!from?.cardId) throw new LineageError('move-empty', { index: source });
  for (const [n, target, position] of [
    [from, destination, source],
    [to, source, destination],
  ] as const) {
    if (isRentalPosition(position, base))
      throw new LineageError('move-rental', { index: position });
    if (!n?.cardId) continue;
    if (n.mode === 'exact') throw new LineageError('move-exact', { index: n.index });
    if (n.mode === 'branch' && (!branchOf(target) || branchOf(target) !== branchOf(n.index)))
      throw new LineageError('move-branch', { index: n.index });
    if (n.mode === 'include' && target > 6)
      throw new LineageError('move-include', { index: n.index });
  }
  const empty = to ?? emptyNode(destination, output, `empty-${destination}`);
  const out = draft
    .filter((n) => n.index !== source && n.index !== destination)
    .map((n) => ({ ...n }));
  out.push({ ...from, index: destination }, { ...empty, index: source });
  return sortByIndex(out);
}

/** 상대 경로(0 = 왼쪽 부모, 1 = 오른쪽 부모) */
function relativePath(root: number, i: number): number[] {
  const path: number[] = [];
  while (i !== root) {
    path.unshift(i % 2 ? 0 : 1);
    i = childOf(i);
  }
  return path;
}

/**
 * source 계통을 destination 위치로 복사(single이면 한 칸만). 원본에 없는 칸은 빈 노드.
 * #0으로 복사하면 적인자 없음·자동이고 실제 개체 연결을 뗀다(앞으로 육성할 주자라서).
 * #7 이상이면 교환·포함 모드는 정확 고정으로 바꾼다.
 */
export function copyBranch(
  draft: Draft,
  source: number,
  destination: number,
  {
    single = false,
    token = '0',
    output,
  }: { single?: boolean; token?: string; output: AptitudeKey },
): DraftNode[] {
  const from = new Set(single ? [source] : branchIndices(source));
  const to = single ? [destination] : branchIndices(destination);
  const byIndex = new Map(draft.map((n) => [n.index, n]));
  const result = new Map(draft.map((n) => [n.index, { ...n }]));
  for (const i of to) {
    let origin = source;
    for (const side of relativePath(destination, i)) origin = origin * 2 + 1 + side;
    const n = from.has(origin) ? byIndex.get(origin) : undefined;
    const instanceId = `copy-${token}-${i}`;
    const value: DraftNode = n ? { ...n, index: i, instanceId } : emptyNode(i, output, instanceId);
    if (i === 0) {
      Object.assign(value, { factor: null, mode: 'auto', factorLocked: false });
      delete value.individualId;
    } else if (!value.factor) value.factor = { type: output, stars: 3 };
    if (i > 6 && (value.mode === 'branch' || value.mode === 'include')) value.mode = 'exact';
    result.set(i, value);
  }
  return sortByIndex([...result.values()]);
}

/** 두 계통 교환(서로 포함 관계면 불가) */
export function swapBranches(
  draft: Draft,
  a: number,
  b: number,
  opts: { token?: string; output: AptitudeKey },
): DraftNode[] {
  if (isInBranch(b, a) || isInBranch(a, b)) throw new LineageError('swap-nested');
  const toB = copyBranch(draft, a, b, { ...opts, token: `${opts.token ?? '0'}a` });
  const toA = copyBranch(draft, b, a, { ...opts, token: `${opts.token ?? '0'}b` });
  const aSet = new Set(branchIndices(a));
  return toB.map((n) => (aSet.has(n.index) ? toA.find((x) => x.index === n.index)! : n));
}

/**
 * 자동 설계 결과를 초안에 반영. 같은 개체(instanceId) 또는 같은 칸의 자동 노드에서 모드·잠금·메모를 이어받고
 * 카드·적인자는 결과 값으로 덮는다. 결과에 없는 칸(실제 개체 아래)은 빈칸.
 */
export function draftFromPlan(
  plan: Pick<LineagePlan, 'nodes'>,
  previous: Draft,
  output: AptitudeKey,
): DraftNode[] {
  const out: DraftNode[] = [];
  for (let i = 0; i <= 30; i++) {
    const n = plan.nodes.find((x) => x.index === i);
    const old =
      (n?.instanceId ? previous.find((p) => p.instanceId === n.instanceId) : undefined) ??
      previous.find((p) => p.index === i && p.mode === 'auto');
    if (!n) {
      out.push({
        ...emptyNode(i, output),
        ...(old?.note ? { note: old.note } : {}),
        ...(old?.badge ? { badge: old.badge } : {}),
      });
      continue;
    }
    out.push({
      index: i,
      instanceId: n.instanceId ?? old?.instanceId ?? `slot-${i}`,
      cardId: n.cardId,
      mode: old?.index === i || old?.instanceId === n.instanceId ? (old?.mode ?? 'auto') : 'auto',
      factor: i === 0 ? null : (n.factor ?? { type: output, stars: 3 }),
      factorLocked: old?.factorLocked ?? false,
      ...(n.individualId ? { individualId: n.individualId } : {}),
      ...(old?.note ? { note: old.note } : {}),
      ...(old?.badge ? { badge: old.badge } : {}),
    });
  }
  return out;
}

/**
 * 후보 기준 재설계 준비(PLN-11): 그 칸에 후보를 정확 고정하는 잠금 하나만 더한다.
 * 다른 잠금이나 대여 원본은 풀지 않는다.
 */
export function pinCandidate(
  draft: Draft,
  index: number,
  cardId: string,
  base?: EditBase | null,
): DraftNode[] {
  const out = draft.map((n) => ({ ...n }));
  const target = out.find((n) => n.index === index);
  if (!target) throw new LineageError('draft-index', { index });
  if (target.mode !== 'auto' && target.cardId !== cardId)
    throw new LineageError('candidate-locked', { index });
  for (const [k, lock] of Object.entries(base?.rentalLocks ?? {})) {
    const i = Number(k);
    const n = out.find((x) => x.index === i);
    if (!n) continue;
    if (i === index && cardId !== lock.cardId)
      throw new LineageError('candidate-rental', { index });
    if (n.mode !== 'auto' && n.cardId !== lock.cardId)
      throw new LineageError('rental-conflict', { index: i });
    Object.assign(n, {
      cardId: lock.cardId,
      factor: lock.factor ? { ...lock.factor } : n.factor,
      mode: 'exact',
      factorLocked: !!lock.factor,
    });
  }
  Object.assign(target, { cardId, mode: index ? 'exact' : 'auto' });
  delete target.individualId;
  return out;
}
