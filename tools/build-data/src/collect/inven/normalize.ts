/**
 * 인벤 원문 → 정규화 이벤트(순수 함수). 네트워크·파일 접근 없음.
 */
import { createHash } from 'node:crypto';
import type { EventChoice, EventReward, TrainingEvent } from '@uma/schema/data';
import type { RawEvent } from './fetch';
import { textOf } from './html';
import { parseChoiceHtml, splitStep } from './reward-parser';

export type OwnerPrefix = 'c' | 's' | 'g';

export const hash8 = (s: string): string =>
  createHash('sha256').update(s).digest('hex').slice(0, 8);

/** 원문 이벤트 목록 → TrainingEvent[] (jpRef는 나중에 채운다). 순서는 인벤 순서 유지 */
export function normalizeEvents(
  raw: RawEvent[],
  prefix: OwnerPrefix,
  ownerId: string,
): TrainingEvent[] {
  const used = new Map<string, number>();
  return raw.map((r) => {
    const { nameKo, step } = splitStep(r.name);
    // 번호를 떼어 낸 이름만 id에 단계를 섞는다(번호가 이름에 남으면 이름만으로 구분된다)
    const stripped = step !== null && nameKo !== textOf(r.name);
    let condition: string[] | null = null;
    const choices: EventChoice[] = [];
    for (const html of r.content) {
      const p = parseChoiceHtml(html, choices.length);
      if (p.condition) condition = [...(condition ?? []), ...p.condition];
      if (p.choice) choices.push(p.choice);
    }
    const base = `${prefix}${ownerId}-${hash8(stripped ? `${step}|${nameKo}` : nameKo)}`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return { id: n > 1 ? `${base}-${n}` : base, nameKo, step, condition, choices, jpRef: null };
  });
}

/** 공통 이벤트 대조 키: 단계 + 이름(①② 연속 공통 이벤트가 같은 이름이어도 구분) */
export const eventKey = (e: { step: number | null; nameKo: string }): string =>
  `${e.step ?? ''}|${e.nameKo}`;

/** 내용 비교용 키(id·jpRef 제외) */
const contentKey = (e: TrainingEvent): string =>
  JSON.stringify([e.nameKo, e.step, e.condition, e.choices]);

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

const LEGACY_STAT: Record<number, string> = {
  101: 'speed',
  102: 'stamina',
  103: 'power',
  104: 'guts',
  105: 'wit',
};
const BASIC_STATS = new Set<string>(Object.values(LEGACY_STAT));

/** 선택지별 보상 토큰(스탯·체력·스킬 Pt·힌트 스킬) — 한·일 공통으로 비교 가능한 것만 */
function eventTokens(e: TrainingEvent): Set<string> {
  const out = new Set<string>();
  for (const c of e.choices) {
    for (const o of c.outcomes) {
      for (const r of o.rewards) {
        if (r.type === 'stat' && BASIC_STATS.has(r.stat))
          out.add(`${c.index}:${r.stat}:${r.value}`);
        else if (r.type === 'energy' || r.type === 'skillPt')
          out.add(`${c.index}:${r.type}:${r.value}`);
        else if ((r.type === 'skillHint' || r.type === 'skill') && r.skillId)
          out.add(`${c.index}:hint:${r.skillId}`);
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
        if (LEGACY_STAT[x.type] && typeof x.val === 'number')
          tokens.add(`${i}:${LEGACY_STAT[x.type]}:${x.val}`);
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

export type JpLinkMethod = 'tokens' | 'step' | 'elimination';

/**
 * 한국어 이벤트 ↔ legacy 일본어 이벤트를 1:1로 연결한다. 세 단계:
 * 1) tokens: 선택지 수가 같고 보상 토큰 유사도 0.5 이상, 최고 점수가 하나뿐
 * 2) step: 서포트 연속 이벤트 ①②③ ↔ 일본 id `8{서포트 id}{단계 3자리}` (선택지 수 같음)
 * 3) elimination: 남은 것 중 선택지 수가 같은 한국어·일본어 이벤트가 각각 하나뿐이면 짝(수치가 한국판에서 바뀐 경우)
 */
export function linkJpRefsDetailed(
  events: TrainingEvent[],
  legacy: LegacyEvent[],
  ownerId?: string,
  minScore = 0.5,
): { events: TrainingEvent[]; methods: Map<number, JpLinkMethod> } {
  const ref = new Map<number, number>();
  const methods = new Map<number, JpLinkMethod>();
  const usedJ = new Set<number>();
  const link = (i: number, j: number, m: JpLinkMethod) => {
    ref.set(i, j);
    usedJ.add(j);
    methods.set(i, m);
  };

  // 1) 보상 토큰
  const pairs: { i: number; j: number; s: number }[] = [];
  const toks = events.map(eventTokens);
  events.forEach((e, i) => {
    const scored = legacy
      .map((l, j) => ({ j, s: l.choices === e.choices.length ? jaccard(toks[i]!, l.tokens) : 0 }))
      .filter((x) => x.s >= minScore)
      .sort((a, b) => b.s - a.s || a.j - b.j);
    if (scored.length && (scored.length === 1 || scored[0]!.s > scored[1]!.s))
      pairs.push({ i, j: scored[0]!.j, s: scored[0]!.s });
  });
  pairs.sort((a, b) => b.s - a.s || a.i - b.i);
  for (const p of pairs) if (!ref.has(p.i) && !usedJ.has(p.j)) link(p.i, p.j, 'tokens');

  // 2) 연속 이벤트 단계
  if (ownerId) {
    const chain = new RegExp(`^8${ownerId}(\\d{3})$`);
    events.forEach((e, i) => {
      if (ref.has(i) || e.step === null) return;
      const cands = legacy
        .map((l, j) => ({ l, j }))
        .filter(
          ({ l, j }) =>
            !usedJ.has(j) &&
            l.choices === e.choices.length &&
            Number(chain.exec(l.id)?.[1]) === e.step,
        );
      if (cands.length === 1) link(i, cands[0]!.j, 'step');
    });
  }

  // 3) 소거: 선택지 수별로 남은 것이 1:1일 때만
  const byN = new Map<number, { is: number[]; js: number[] }>();
  events.forEach((e, i) => {
    if (ref.has(i)) return;
    const g = byN.get(e.choices.length) ?? { is: [], js: [] };
    g.is.push(i);
    byN.set(e.choices.length, g);
  });
  legacy.forEach((l, j) => {
    if (usedJ.has(j)) return;
    byN.get(l.choices)?.js.push(j);
  });
  for (const g of byN.values())
    if (g.is.length === 1 && g.js.length === 1) link(g.is[0]!, g.js[0]!, 'elimination');

  return {
    events: events.map((e, i) => ({ ...e, jpRef: ref.has(i) ? legacy[ref.get(i)!]!.id : null })),
    methods,
  };
}

export function linkJpRefs(
  events: TrainingEvent[],
  legacy: LegacyEvent[],
  ownerId?: string,
): TrainingEvent[] {
  return linkJpRefsDetailed(events, legacy, ownerId).events;
}

// ── 일본어 원본으로 보정 ─────────────────────────────────────

const isSkillReward = (r: EventReward): boolean =>
  (r.type === 'skillHint' || r.type === 'skill') && !!r.skillId;

/**
 * 인벤 선택지에 스킬 힌트가 하나도 없는데, 연결된 일본어 이벤트의 같은 선택지는 모든 결과 패턴에서
 * 같은 힌트를 주면 그 힌트를 채운다(fix: 'jp'). 결과 분기가 여럿인 선택지는 어느 분기인지 몰라 건너뛴다.
 */
export function fillJpHints(
  events: TrainingEvent[],
  legacySupport: any,
  skillName: (id: string) => string | undefined,
): { events: TrainingEvent[]; filled: number } {
  const byId = new Map<string, any>(
    (legacySupport?.events ?? []).map((e: any) => [String(e.id), e]),
  );
  let filled = 0;
  const out = events.map((e) => {
    const le = e.jpRef ? byId.get(e.jpRef) : undefined;
    if (!le) return e;
    const choices = e.choices.map((c) => {
      if (c.outcomes.length !== 1 || c.outcomes.some((o) => o.rewards.some(isSkillReward)))
        return c;
      const results: any[] = le.choices?.[c.index]?.results ?? [];
      const hintSets: string[] = results.map((r) =>
        (r.effects ?? [])
          .filter((x: any) => x.type === 311 && x.skillId != null)
          .map((x: any) => `${x.skillId}:${x.val}`)
          .sort()
          .join(','),
      );
      if (!hintSets.length || !hintSets[0] || hintSets.some((h) => h !== hintSets[0])) return c;
      const hints: EventReward[] = hintSets[0].split(',').map((h: string) => {
        const [id, lv] = h.split(':') as [string, string];
        return {
          type: 'skillHint',
          skillId: id,
          nameKo: skillName(id) ?? id,
          hintLv: Number(lv) > 0 ? Number(lv) : null,
          fix: 'jp',
        };
      });
      filled += hints.length;
      return {
        ...c,
        outcomes: [{ ...c.outcomes[0]!, rewards: [...c.outcomes[0]!.rewards, ...hints] }],
      };
    });
    return { ...e, choices };
  });
  return { events: out, filled };
}

/** 링크 없는 힌트·스킬 문구를 카탈로그 한국어 스킬 이름(정확히 하나 일치)으로 id를 찾는다(fix: 'name') */
export function resolveSkillNames(
  events: TrainingEvent[],
  idByName: Map<string, string>,
): { events: TrainingEvent[]; resolved: number } {
  let resolved = 0;
  const out = events.map((e) => ({
    ...e,
    choices: e.choices.map((c) => ({
      ...c,
      outcomes: c.outcomes.map((o) => ({
        ...o,
        rewards: o.rewards.map((r): EventReward => {
          if (r.type !== 'skillHint' || r.skillId) return r;
          const id = idByName.get(r.nameKo);
          if (!id) return r;
          resolved++;
          return { ...r, skillId: id, fix: 'name' };
        }),
      })),
    })),
  }));
  return { events: out, resolved };
}
