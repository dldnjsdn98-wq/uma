/**
 * 스킬 인덱스: byId, 계열(families), 상위·하위 관계, 서포트 → 스킬, 해로운 효과 분류.
 * 효과·조건 문장화는 describe.ts. 순수 함수만 둔다.
 */
import { normalizeText } from '@uma/core';
import type { SkillDetailsFile, SkillIndexFile, SkillIndexItem } from '@uma/schema/data';
import { classifyHarm, type SkillHarm } from '../event-rules/index.ts';

export * from './describe.ts';
export * from './rank.ts';
export * from './remaining.ts';

export type SkillKind = 'normal' | 'rare' | 'unique' | 'evolution' | 'inherited';

/** 분류: 계승 / 일반(등급1) / 레어(등급2) / 고유(등급3~5) / 진화(등급6) */
export function skillKind(skill: Pick<SkillIndexItem, 'rarity' | 'inherited'>): SkillKind {
  if (skill.inherited) return 'inherited';
  if (skill.rarity >= 6) return 'evolution';
  if (skill.rarity >= 3) return 'unique';
  return skill.rarity === 2 ? 'rare' : 'normal';
}

export interface SkillEntry extends SkillIndexItem {
  kind: SkillKind;
  harm: SkillHarm | null;
  /** 이벤트(레이싱 카니발 등) 보너스만 있는 스킬. 레이스 효과가 없다(상세가 있을 때만 판별) */
  eventOnly: boolean;
  /** 검색용 정규화 문자열(이름·id, 상세가 있으면 설명 포함) */
  searchKey: string;
}

/** 약점 스킬인지(×, 자기 페널티). 페널티는 상세로 만든 색인에서만 안다 */
export const isWeakness = (s: Pick<SkillEntry, 'name' | 'harm'>): boolean =>
  s.harm === 'penalty' || s.name.endsWith('×');

export interface SkillIndex {
  readonly all: readonly SkillEntry[];
  byId(id: string): SkillEntry | undefined;
  /**
   * 같은 계열(자기 포함, id 오름차순): versions·parents의 전이 폐쇄.
   * 계승 스킬은 원래 고유 스킬과 같은 계열이다(본육성 중복 판단용).
   */
  family(id: string): readonly string[];
  /** versions 안에서 자기보다 위 단계(가까운 순) */
  upper(id: string): readonly string[];
  /** versions 안에서 자기보다 아래 단계(가까운 순) */
  lower(id: string): readonly string[];
  /** 서포트 카드가 힌트·이벤트로 주는 스킬 */
  bySupport(supportId: string): { hint: readonly string[]; event: readonly string[] };
}

/**
 * id → 계열(자기 포함, 정렬). 서로 연결된 스킬을 모두 하나로 묶는다(union-find).
 * 현행은 4패스 근사였다.
 */
export function families(
  items: readonly Pick<SkillIndexItem, 'id' | 'versions' | 'parents'>[],
  links: (s: Pick<SkillIndexItem, 'versions' | 'parents'>) => readonly string[] = (s) => [
    ...s.versions,
    ...s.parents,
  ],
): Map<string, readonly string[]> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = x;
    while (c !== r) {
      const next = parent.get(c)!;
      parent.set(c, r);
      c = next;
    }
    return r;
  };
  const known = new Set(items.map((s) => s.id));
  for (const s of items) parent.set(s.id, s.id);
  for (const s of items)
    for (const v of links(s)) {
      if (!known.has(v)) continue;
      const a = find(s.id);
      const b = find(v);
      if (a !== b) parent.set(a, b);
    }
  const groups = new Map<string, string[]>();
  for (const s of items) {
    const r = find(s.id);
    const g = groups.get(r);
    if (g) g.push(s.id);
    else groups.set(r, [s.id]);
  }
  const out = new Map<string, readonly string[]>();
  for (const g of groups.values()) {
    g.sort(byNumericId);
    for (const id of g) out.set(id, g);
  }
  return out;
}

/** 효과 종류 501~: 이벤트(레이싱 카니발) 보너스. 레이스 능력이 아니다 */
const EVENT_EFFECT_MIN = 501;

/** 효과가 모두 이벤트 보너스인 스킬인지(카니발 보너스 등) */
export function isEventOnly(detail: Pick<SkillDetailsFile['items'][number], 'groups'>): boolean {
  const effects = detail.groups.flatMap((g) => g.effects);
  return effects.length > 0 && effects.every((e) => e.type >= EVENT_EFFECT_MIN);
}

const byNumericId = (a: string, b: string) => Number(a) - Number(b) || a.localeCompare(b);

/** 단계 순서: 등급 높은 것이 위, 같은 등급은 id가 작은 것이 위(◎ → ○ → ×) */
const tierOrder = (a: SkillIndexItem, b: SkillIndexItem) =>
  b.rarity - a.rarity || byNumericId(a.id, b.id);

const EMPTY: readonly string[] = [];

/**
 * 스킬 데이터로 인덱스를 만든다. 상세(details)를 주면 효과로 디버프·자기 페널티를 분류한다
 * (판정에서 페널티 제외·디버프 금지에 필요하므로 판정을 쓰는 곳은 상세도 넘긴다).
 */
export function buildSkillIndex(index: SkillIndexFile, details?: SkillDetailsFile): SkillIndex {
  const detailById = new Map(details?.items.map((d) => [d.id, d]) ?? []);
  const all: SkillEntry[] = index.items.map((s) => {
    const d = detailById.get(s.id);
    return {
      ...s,
      kind: skillKind(s),
      harm: d ? classifyHarm(d) : null,
      eventOnly: d ? isEventOnly(d) : false,
      searchKey: normalizeText(`${s.name} ${s.id} ${d?.description ?? ''}`),
    };
  });
  const byId = new Map(all.map((s) => [s.id, s]));
  const fam = families(all);
  const tiers = families(all, (s) => s.versions);
  const ordered = new Map<string, readonly string[]>();
  const tierList = (id: string) => {
    // 자료에 없는 id(저장해 둔 옛 id 등)는 family처럼 자기 하나뿐인 것으로 본다
    if (!byId.has(id)) return [id];
    let list = ordered.get(id);
    if (!list) {
      list = (tiers.get(id) ?? [id])
        .map((x) => byId.get(x)!)
        .sort(tierOrder)
        .map((s) => s.id);
      for (const x of list) ordered.set(x, list);
    }
    return list;
  };
  const hint = new Map<string, string[]>();
  const event = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => {
    const l = m.get(k);
    if (l) l.push(v);
    else m.set(k, [v]);
  };
  for (const s of all) {
    for (const c of s.hintSupports) push(hint, c, s.id);
    for (const c of s.eventSupports) push(event, c, s.id);
  }
  return {
    all,
    byId: (id) => byId.get(id),
    family: (id) => fam.get(id) ?? [id],
    upper: (id) => {
      const l = tierList(id);
      return l.slice(0, l.indexOf(id)).reverse();
    },
    lower: (id) => {
      const l = tierList(id);
      return l.slice(l.indexOf(id) + 1);
    },
    bySupport: (supportId) => ({
      hint: hint.get(supportId) ?? EMPTY,
      event: event.get(supportId) ?? EMPTY,
    }),
  };
}
