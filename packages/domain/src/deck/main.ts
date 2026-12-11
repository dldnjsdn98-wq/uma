/**
 * 본육성 덱(DECK-05)과 인자 비교(DECK-10).
 */
import type { Card, Support } from '@uma/schema/data';
import type { SkillIndex } from '../skills/index.ts';
import { supportSkills } from './design.ts';

export type AcquireKind =
  'hint' | 'event' | 'innate' | 'awakening' | 'unique' | 'evolution' | 'cardEvent';

export interface AcquireRoute {
  kind: AcquireKind;
  /** 서포트 id 또는 육성 카드 id */
  source: string;
}

/** 덱(서포트)과 육성 카드 본체에서 얻는 스킬 → 경로 */
export function acquisition(
  supports: readonly Pick<Support, 'id' | 'hintSkills' | 'eventSkills'>[],
  card?: Pick<Card, 'id' | 'skills'> | null,
): Map<string, AcquireRoute[]> {
  const out = new Map<string, AcquireRoute[]>();
  const add = (id: string, r: AcquireRoute) => out.set(id, [...(out.get(id) ?? []), r]);
  for (const s of supports)
    for (const { id, route } of supportSkills(s)) add(id, { kind: route, source: s.id });
  if (card) {
    const k = card.skills;
    for (const id of k.innate) add(id, { kind: 'innate', source: card.id });
    for (const id of k.awakening) add(id, { kind: 'awakening', source: card.id });
    for (const id of k.unique) add(id, { kind: 'unique', source: card.id });
    for (const id of k.evolution) add(id, { kind: 'evolution', source: card.id });
    for (const id of k.event) add(id, { kind: 'cardEvent', source: card.id });
  }
  return out;
}

export type MainDeckWarning =
  | { code: 'empty'; slot: number }
  | { code: 'duplicate-character'; slot: number; other: number }
  | { code: 'runner-character'; slot: number }
  | { code: 'unowned'; slot: number };

/**
 * 본육성 덱 경고: 빈칸 / 같은 캐릭터 중복 / 최종 주자와 같은 캐릭터 / 1~5번 미보유(대여는 6번만).
 * slot은 0부터.
 */
export function mainDeckWarnings(
  slots: readonly (string | null)[],
  o: {
    owned: (id: string) => boolean;
    characterOf: (id: string) => string | null;
    runnerCharacterId?: string | null;
  },
): MainDeckWarning[] {
  const out: MainDeckWarning[] = [];
  const seen = new Map<string, number>();
  slots.forEach((id, slot) => {
    if (!id) return void out.push({ code: 'empty', slot });
    const ch = o.characterOf(id);
    if (ch != null) {
      if (o.runnerCharacterId != null && ch === o.runnerCharacterId)
        out.push({ code: 'runner-character', slot });
      const prev = seen.get(ch);
      if (prev !== undefined) out.push({ code: 'duplicate-character', slot, other: prev });
      else seen.set(ch, slot);
    }
    if (slot < slots.length - 1 && !o.owned(id)) out.push({ code: 'unowned', slot });
  });
  return out;
}

/** 인자로 남기는 이득 */
export type FactorBenefit =
  /** 본육성 주자 본체 기본·각성 스킬과 같음: 인자 불필요 */
  | 'fixed'
  /** 본육성 경로가 있음(같은 계열 포함): 보완 */
  | 'main-dup'
  /** 본육성 경로 없음: 우선 */
  | 'priority'
  /** 인자작 경로 없음 */
  | 'no-route';

export function factorBenefit(
  skillId: string,
  factorRoutes: ReadonlyMap<string, readonly AcquireRoute[]>,
  mainRoutes: ReadonlyMap<string, readonly AcquireRoute[]>,
  index: SkillIndex,
): FactorBenefit {
  if (!factorRoutes.get(skillId)?.length) return 'no-route';
  const exact = mainRoutes.get(skillId) ?? [];
  if (exact.some((r) => r.kind === 'innate' || r.kind === 'awakening')) return 'fixed';
  return index.family(skillId).some((id) => mainRoutes.get(id)?.length) ? 'main-dup' : 'priority';
}

export interface RouteDelta {
  /** 편성을 바꾸면 새로 얻는 스킬(관련 스킬만, 앞이 중요) */
  gained: string[];
  /** 편성을 바꾸면 잃는 스킬 */
  lost: string[];
  /** 잘리기 전 전체 수 */
  gainedTotal: number;
  lostTotal: number;
}

/**
 * 본육성 편성 비교(DECK-05): 지금 경로(current)와 새 편성 경로(next)의 스킬 증감.
 * relevant가 true인 스킬만 보고, order(작을수록 앞)로 정렬해 각각 limit개까지 낸다(현행 12).
 */
export function routeDelta(
  current: ReadonlyMap<string, readonly AcquireRoute[]>,
  next: ReadonlyMap<string, readonly AcquireRoute[]>,
  relevant: (skillId: string) => boolean,
  order: (skillId: string) => number = () => 0,
  limit = 12,
): RouteDelta {
  const has = (m: ReadonlyMap<string, readonly AcquireRoute[]>, id: string) =>
    (m.get(id)?.length ?? 0) > 0;
  const sort = (ids: string[]) =>
    ids.filter(relevant).sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const gained = sort([...next.keys()].filter((id) => has(next, id) && !has(current, id)));
  const lost = sort([...current.keys()].filter((id) => has(current, id) && !has(next, id)));
  return {
    gained: gained.slice(0, limit),
    lost: lost.slice(0, limit),
    gainedTotal: gained.length,
    lostTotal: lost.length,
  };
}
