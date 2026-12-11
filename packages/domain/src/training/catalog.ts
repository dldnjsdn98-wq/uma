/**
 * 육성 이벤트·스킬 대조표(TRN-03·04). 이벤트 데이터(T01b, `TrainingEventsFile`)와 스킬 목록으로 만들고,
 * OCR 원문(이벤트 제목·힌트 스킬 이름)을 id로 바꾼다. 순수 함수(데이터는 부르는 쪽이 읽어 넘긴다).
 */
import type {
  EventChoice,
  EventReward,
  TrainingEvent,
  TrainingEventsCommonFile,
  TrainingEventsFile,
} from '@uma/schema/data';
import { fixGradeSymbol, hangulKey, similarity, textKey } from './text.ts';

/** 이벤트 소유자: 서포트(덱 칸 번호와 id), 육성마, 공통 */
export type EventOwner =
  | { kind: 'support'; id: string; slot: number }
  | { kind: 'chara'; id: string }
  | { kind: 'common' };

export interface IndexedEvent {
  event: TrainingEvent;
  owner: EventOwner;
  key: string;
}

export interface EventIndex {
  readonly all: readonly IndexedEvent[];
  byId(id: string): IndexedEvent | undefined;
  /** 소유자별(서포트는 덱 칸 순, 그다음 육성마·공통) */
  readonly owners: readonly { owner: EventOwner; events: readonly IndexedEvent[] }[];
}

export interface DeckEventFiles {
  /** 덱 칸 순서(6칸). 자료 없는 카드는 null */
  supports: readonly ({ id: string; file: TrainingEventsFile | null } | null)[];
  chara?: { id: string; file: TrainingEventsFile | null } | null;
  common?: TrainingEventsCommonFile | null;
}

/** 덱 이벤트 대조표. 육성마 파일의 commonEventIds가 있으면 공통 이벤트는 그것만 넣는다 */
export function buildEventIndex(files: DeckEventFiles): EventIndex {
  const owners: { owner: EventOwner; events: IndexedEvent[] }[] = [];
  const all: IndexedEvent[] = [];
  const seen = new Set<string>();
  const add = (owner: EventOwner, items: readonly TrainingEvent[]) => {
    const events: IndexedEvent[] = [];
    for (const event of items) {
      if (seen.has(event.id)) continue;
      seen.add(event.id);
      const e = { event, owner, key: textKey(event.nameKo) };
      events.push(e);
      all.push(e);
    }
    if (events.length) owners.push({ owner, events });
  };
  files.supports.forEach((s, slot) => {
    if (s?.file) add({ kind: 'support', id: s.id, slot }, s.file.items);
  });
  if (files.chara?.file) add({ kind: 'chara', id: files.chara.id }, files.chara.file.items);
  if (files.common) {
    const allow = files.chara?.file?.commonEventIds;
    const items =
      allow && allow.length
        ? files.common.items.filter((e) => allow.includes(e.id))
        : files.common.items;
    add({ kind: 'common' }, items);
  }
  const map = new Map(all.map((e) => [e.event.id, e]));
  return { all, owners, byId: (id) => map.get(id) };
}

export interface EventMatch {
  id: string;
  score: number;
}

/** 제목 대조 최소 비슷함 */
export const EVENT_MATCH_MIN = 0.62;

/**
 * 이벤트 제목 원문 → 후보(비슷함 순). 같은 제목이 여럿이면(연속 이벤트 단계) 모두 같은 점수로 낸다.
 * 고르는 것은 상태 계산(아직 안 본 가장 이른 단계)이 한다.
 */
export function matchEventTitle(index: EventIndex, raw: string | null): EventMatch[] {
  if (!raw) return [];
  const key = textKey(raw);
  if (key.length < 2) return [];
  const out: EventMatch[] = [];
  for (const e of index.all) {
    const score = similarity(key, e.key);
    if (score >= EVENT_MATCH_MIN) out.push({ id: e.event.id, score });
  }
  if (!out.length) {
    // 라틴·숫자·기호를 잘못 읽은 제목: 한글만으로 다시(한글 4자 이상일 때)
    const hk = hangulKey(raw);
    if (hk.length >= 4)
      for (const e of index.all) {
        const score = similarity(hk, hangulKey(e.event.nameKo)) * 0.95;
        if (score >= EVENT_MATCH_MIN) out.push({ id: e.event.id, score });
      }
  }
  out.sort((a, b) => b.score - a.score);
  const top = out[0]?.score ?? 0;
  // 확실히 낮은 후보는 버린다(같은 점수대만 남김)
  return out.filter((m) => m.score >= top - 0.02);
}

export interface SkillEntry {
  id: string;
  name: string;
  /** 기본 필요 Pt(모르면 null) */
  cost: number | null;
}

export interface SkillDictionary {
  byId(id: string): SkillEntry | undefined;
  /** 이름 원문 → 스킬. 애매하면(같은 정도로 가까운 다른 이름) ambiguous */
  match(raw: string): { skill: SkillEntry; score: number; ambiguous: boolean } | null;
}

export const SKILL_MATCH_MIN = 0.7;

/** 스킬 이름 사전. ○·◎ 같은 등급 기호는 글자로 남겨 구분한다 */
export function buildSkillDictionary(skills: readonly SkillEntry[]): SkillDictionary {
  const symKey = (s: string) =>
    textKey(s.replace(/◎/g, ' qqd ').replace(/[○◯]/g, ' qqo ').replace(/[×✕]/g, ' qqx '));
  const entries = skills.map((s) => ({ s, key: symKey(s.name) })).filter((e) => e.key);
  const exact = new Map<string, SkillEntry>();
  for (const e of entries) if (!exact.has(e.key)) exact.set(e.key, e.s);
  const ids = new Map(skills.map((s) => [s.id, s]));
  return {
    byId: (id) => ids.get(id),
    match(raw) {
      const key = symKey(fixGradeSymbol(raw));
      if (key.length < 2) return null;
      const hit = exact.get(key);
      if (hit) return { skill: hit, score: 1, ambiguous: false };
      let best: { skill: SkillEntry; score: number; ambiguous: boolean } | null = null;
      for (const e of entries) {
        const score = similarity(key, e.key);
        if (score < SKILL_MATCH_MIN) continue;
        if (!best || score > best.score) best = { skill: e.s, score, ambiguous: false };
        else if (score === best.score && e.s.name !== best.skill.name) best.ambiguous = true;
      }
      return best;
    },
  };
}

/** 힌트 Lv별 할인율(0~5) */
export const HINT_DISCOUNT = [0, 0.1, 0.2, 0.3, 0.35, 0.4] as const;
export const MAX_HINT_LV = 5;

/** 힌트 할인 반영 필요 Pt(추정, 다른 할인 효과는 빼고). 기본 비용을 모르면 null */
export function discountedCost(cost: number | null, hintLv: number): number | null {
  if (cost == null) return null;
  const lv = Math.max(0, Math.min(MAX_HINT_LV, Math.floor(hintLv)));
  return Math.round(cost * (1 - HINT_DISCOUNT[lv]!));
}

// ── 선택지 요약(이벤트 선택지 도우미) ─────────────────────────────────────

export interface Range {
  min: number;
  max: number;
}

export interface ChoiceSummary {
  index: number;
  label: string | null;
  kind: EventChoice['kind'];
  /** 스탯(스피드… / all / random / lastTrained)별 범위. 분기가 여럿이면 최소·최대 */
  stats: Partial<Record<string, Range>>;
  energy: Range | null;
  maxEnergy: Range | null;
  mood: Range | null;
  skillPt: Range | null;
  bond: Range | null;
  hints: { skillId: string | null; name: string; hintLv: number | null }[];
  /** 상태 획득·해소 등 그 밖의 효과(원문 이름) */
  statuses: { name: string; gain: boolean }[];
  /** 분기 이름("성공 시" 등)이 있으면 true(결과가 확률적) */
  branched: boolean;
  chainEnd: boolean;
}

const widen = (r: Range | null | undefined, v: number, max?: number): Range => {
  const lo = Math.min(v, max ?? v);
  const hi = Math.max(v, max ?? v);
  return r ? { min: Math.min(r.min, lo), max: Math.max(r.max, hi) } : { min: lo, max: hi };
};

/** 선택지 하나의 결과를 표시용으로 모은다 */
export function summarizeChoice(choice: EventChoice): ChoiceSummary {
  const s: ChoiceSummary = {
    index: choice.index,
    label: choice.label,
    kind: choice.kind,
    stats: {},
    energy: null,
    maxEnergy: null,
    mood: null,
    skillPt: null,
    bond: null,
    hints: [],
    statuses: [],
    branched: choice.outcomes.length > 1 || choice.outcomes.some((o) => o.when !== null),
    chainEnd: false,
  };
  const hintKeys = new Set<string>();
  for (const o of choice.outcomes)
    for (const r of o.rewards as EventReward[]) {
      switch (r.type) {
        case 'stat':
          s.stats[r.stat] = widen(s.stats[r.stat], r.value, r.max);
          break;
        case 'energy':
          s.energy = widen(s.energy, r.value, r.max);
          break;
        case 'maxEnergy':
          s.maxEnergy = widen(s.maxEnergy, r.value, r.max);
          break;
        case 'mood':
          s.mood = widen(s.mood, r.value, r.max);
          break;
        case 'skillPt':
          s.skillPt = widen(s.skillPt, r.value, r.max);
          break;
        case 'bond':
          s.bond = widen(s.bond, r.value, r.max);
          break;
        case 'skillHint': {
          const k = r.skillId ?? r.nameKo;
          if (hintKeys.has(k)) break;
          hintKeys.add(k);
          s.hints.push({ skillId: r.skillId, name: r.nameKo, hintLv: r.hintLvMax ?? r.hintLv });
          break;
        }
        case 'status':
          s.statuses.push({ name: r.nameKo, gain: r.gain });
          break;
        case 'chainEnd':
          s.chainEnd = true;
          break;
        default:
          break;
      }
    }
  return s;
}

/** 이벤트가 주는 스킬 힌트(모든 선택지 합, 중복 제거) */
export function eventHints(event: TrainingEvent): { skillId: string | null; name: string }[] {
  const out = new Map<string, { skillId: string | null; name: string }>();
  for (const c of event.choices)
    for (const o of c.outcomes)
      for (const r of o.rewards)
        if (r.type === 'skillHint')
          out.set(r.skillId ?? r.nameKo, { skillId: r.skillId, name: r.nameKo });
  return [...out.values()];
}
