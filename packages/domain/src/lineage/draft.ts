/**
 * 트리 초안(편집 상태). 31칸을 항상 채운다. 같은 의상이라도 칸마다 개체·인자 이력은 독립이다.
 * - mode: auto(자동 · 변경 가능) / exact(정확 위치 고정) / branch(같은 계통 부모↔조부모 교환) / include(6칸 안 어디든)
 * - factorLocked: 남길 적인자 유지(위치 또는 개체를 따라간다)
 * - individualId: 인자 평가(FAC)에 등록한 실제 개체. 있으면 그 칸 아래 계통은 이미 끝난 육성이다
 */
import { isAptitudeKey, type AptitudeKey, type RedFactor } from '../grades/index.ts';
import { raceTypes, type LineageRace } from './targets.ts';
import { MAX_INDEX, TREE_SIZE } from './tree.ts';

export type PositionMode = 'auto' | 'exact' | 'branch' | 'include';
export const POSITION_MODES: readonly PositionMode[] = ['auto', 'exact', 'branch', 'include'];

export interface DraftNode {
  index: number;
  instanceId: string;
  /** 빈칸 '' */
  cardId: string;
  mode: PositionMode;
  /** #0은 null */
  factor: RedFactor | null;
  factorLocked: boolean;
  individualId?: string;
  note?: string;
  badge?: string;
}
export type Draft = readonly DraftNode[];

export const NOTE_MAX = 2000;
export const BADGE_MAX = 40;

/** 빈 노드. 적인자 기본값은 대회 거리 종류 3★ */
export function emptyNode(
  index: number,
  output: AptitudeKey,
  instanceId = `slot-${index}`,
): DraftNode {
  return {
    index,
    instanceId,
    cardId: '',
    mode: 'auto',
    factor: index === 0 ? null : { type: output, stars: 3 },
    factorLocked: false,
  };
}

export const defaultOutput = (race: LineageRace): AptitudeKey => raceTypes(race)[1];

/** 31칸을 채우고 인덱스 순으로 정렬한 새 초안 */
export function fillDraft(draft: Draft, output: AptitudeKey): DraftNode[] {
  const byIndex = new Map(draft.map((n) => [n.index, n]));
  return Array.from({ length: TREE_SIZE }, (_, i) => {
    const n = byIndex.get(i);
    if (!n) return emptyNode(i, output);
    if (i === 0) return { ...n, factor: null, mode: 'auto', factorLocked: false };
    return n.factor ? n : { ...n, factor: { type: output, stars: 3 } };
  });
}

export const nodeAt = (draft: Draft, i: number) => draft.find((n) => n.index === i);

/** 저장값 정리(알 수 없는 값은 기본값으로) */
export function sanitizeNode(
  n: Partial<DraftNode> & { index: number },
  output: AptitudeKey,
): DraftNode {
  const base = emptyNode(n.index, output, n.instanceId || `slot-${n.index}`);
  const factor =
    n.index === 0
      ? null
      : n.factor && isAptitudeKey(n.factor.type) && [1, 2, 3].includes(n.factor.stars)
        ? { type: n.factor.type, stars: n.factor.stars }
        : base.factor;
  return {
    ...base,
    cardId: typeof n.cardId === 'string' && /^\d*$/.test(n.cardId) ? n.cardId : '',
    mode: n.mode && (POSITION_MODES as string[]).includes(n.mode) ? n.mode : 'auto',
    factor,
    factorLocked: Boolean(n.factorLocked) && n.index > 0,
    ...(n.individualId ? { individualId: n.individualId } : {}),
    ...(n.note ? { note: n.note.slice(0, NOTE_MAX) } : {}),
    ...(n.badge ? { badge: n.badge.slice(0, BADGE_MAX) } : {}),
  };
}

export const isValidIndex = (i: unknown): i is number =>
  Number.isInteger(i) && (i as number) >= 0 && (i as number) <= MAX_INDEX;
