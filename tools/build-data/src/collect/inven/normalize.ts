/**
 * 인벤 원문 → 정규화 이벤트(순수 함수). 네트워크·파일 접근 없음.
 */
import { createHash } from 'node:crypto';
import type { EventChoice, TrainingEvent } from '@uma/schema/data';
import type { RawEvent } from './fetch';
import { parseChoiceHtml, splitStep } from './reward-parser';

export type OwnerPrefix = 'c' | 's' | 'g';

const hash8 = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 8);

/** 원문 이벤트 목록 → TrainingEvent[] (jpRef는 나중에 채운다). 순서는 인벤 순서 유지 */
export function normalizeEvents(raw: RawEvent[], prefix: OwnerPrefix, ownerId: string): TrainingEvent[] {
  const used = new Map<string, number>();
  return raw.map((r) => {
    const { nameKo, step } = splitStep(r.name);
    let condition: string[] | null = null;
    const choices: EventChoice[] = [];
    for (const html of r.content) {
      const p = parseChoiceHtml(html, choices.length);
      if (p.condition) condition = [...(condition ?? []), ...p.condition];
      if (p.choice) choices.push(p.choice);
    }
    const base = `${prefix}${ownerId}-${hash8(step ? `${step}|${nameKo}` : nameKo)}`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return { id: n > 1 ? `${base}-${n}` : base, nameKo, step, condition, choices, jpRef: null };
  });
}

/** 공통 이벤트 대조 키: 단계 + 이름(①② 연속 공통 이벤트가 같은 이름이어도 구분) */
export const eventKey = (e: { step: number | null; nameKo: string }): string => `${e.step ?? ''}|${e.nameKo}`;

/** 내용 비교용 키(id·jpRef 제외) */
export const contentKey = (e: TrainingEvent): string => JSON.stringify([e.nameKo, e.step, e.condition, e.choices]);

/**
 * 육성마 상세에는 공통 이벤트가 섞여 나온다. 이름·내용이 공통 이벤트와 같으면 빼고 공통 id로 가리킨다.
 * 이름만 같고 내용이 다르면 캐릭터 고유 변형으로 보고 남긴다.
 */
export function splitCommon(
  events: TrainingEvent[],
  common: Map<string, TrainingEvent>, // eventKey → 공통 이벤트
): { own: TrainingEvent[]; commonIds: string[]; variants: string[] } {
  const own: TrainingEvent[] = [];
  const commonIds: string[] = [];
  const variants: string[] = [];
  for (const e of events) {
    const c = common.get(eventKey(e));
    if (c && contentKey(c) === contentKey(e)) commonIds.push(c.id);
    else {
      if (c) variants.push(e.nameKo);
      own.push(e);
    }
  }
  return { own, commonIds, variants };
}

// ── 일본어 원본(legacy) 연결 ─────────────────────────────────

const LEGACY_STAT: Record<number, string> = { 101: 'speed', 102: 'stamina', 103: 'power', 104: 'guts', 105: 'wit' };
const BASIC_STATS = new Set<string>(Object.values(LEGACY_STAT));

/** 선택지별 보상 토큰(스탯·체력·스킬 Pt·힌트 스킬) — 한·일 공통으로 비교 가능한 것만 */
export function eventTokens(e: TrainingEvent): Set<string> {
  const out = new Set<string>();
  for (const c of e.choices) {
    for (const o of c.outcomes) {
      for (const r of o.rewards) {
        if (r.type === 'stat' && BASIC_STATS.has(r.stat)) out.add(`${c.index}:${r.stat}:${r.value}`);
        else if (r.type === 'energy' || r.type === 'skillPt') out.add(`${c.index}:${r.type}:${r.value}`);
        else if ((r.type === 'skillHint' || r.type === 'skill') && r.skillId) out.add(`${c.index}:hint:${r.skillId}`);
      }
    }
  }
  return out;
}

export interface LegacyEvent {
  id: string;
  choices: number;
  tokens: Set<string>;
}

/** legacy 서포트 이벤트(일본어) → 비교용 요약. 결과 패턴이 여럿이면 첫 패턴(기본 결과)만 쓴다 */
export function legacyEventSummaries(support: any): LegacyEvent[] {
  return (support?.events ?? []).map((e: any) => {
    const tokens = new Set<string>();
    (e.choices ?? []).forEach((c: any, i: number) => {
      const first = (c.results ?? [])[0];
      for (const x of first?.effects ?? []) {
        if (LEGACY_STAT[x.type] && typeof x.val === 'number') tokens.add(`${i}:${LEGACY_STAT[x.type]}:${x.val}`);
        else if (x.type === 201 && typeof x.val === 'number') tokens.add(`${i}:energy:${x.val}`);
        else if (x.type === 301 && typeof x.val === 'number') tokens.add(`${i}:skillPt:${x.val}`);
        else if (x.type === 311 && x.skillId != null) tokens.add(`${i}:hint:${x.skillId}`);
      }
    });
    return { id: String(e.id), choices: (e.choices ?? []).length, tokens };
  });
}

const jaccard = (a: Set<string>, b: Set<string>): number => {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
};

/**
 * 한국어 이벤트 ↔ legacy 일본어 이벤트를 선택지 수와 보상 토큰 유사도로 1:1 연결한다.
 * 점수 0.5 이상, 최고 점수가 하나뿐일 때만 연결(애매하면 null).
 */
export function linkJpRefs(events: TrainingEvent[], legacy: LegacyEvent[], minScore = 0.5): TrainingEvent[] {
  const pairs: { i: number; j: number; s: number }[] = [];
  const toks = events.map(eventTokens);
  events.forEach((e, i) => {
    const scored = legacy
      .map((l, j) => ({ j, s: l.choices === e.choices.length ? jaccard(toks[i]!, l.tokens) : 0 }))
      .filter((x) => x.s >= minScore)
      .sort((a, b) => b.s - a.s || a.j - b.j);
    if (scored.length && (scored.length === 1 || scored[0]!.s > scored[1]!.s)) pairs.push({ i, j: scored[0]!.j, s: scored[0]!.s });
  });
  pairs.sort((a, b) => b.s - a.s || a.i - b.i);
  const usedI = new Set<number>();
  const usedJ = new Set<number>();
  const ref = new Map<number, string>();
  for (const p of pairs) {
    if (usedI.has(p.i) || usedJ.has(p.j)) continue;
    usedI.add(p.i);
    usedJ.add(p.j);
    ref.set(p.i, legacy[p.j]!.id);
  }
  return events.map((e, i) => ({ ...e, jpRef: ref.get(i) ?? null }));
}
