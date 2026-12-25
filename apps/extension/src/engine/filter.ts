import { kstDate } from '@uma/core';
import type { FactorClassifier } from './classify.ts';
import { BLUE_FACTORS, RED_FACTORS } from './classify.ts';
import {
  WHITE_KINDS,
  type CountScope,
  type FactorRow,
  type FriendRecord,
  type G1Scope,
  type InvenKind,
} from './types.ts';

/* ───────── 조건 ───────── */

export interface ColorCondition {
  /** 종류 이름(스피드·잔디 …). 빈 문자열이면 아무 종류 */
  name: string;
  /** 집계 범위의 별 수 최솟값. 0이면 조건 없음 */
  minStars: number;
}

export interface FilterSettings {
  scope: CountScope;
  minWhite: number;
  minSkills: number;
  minG1: number;
  g1Scope: G1Scope;
  /** 최근 2개월(KST 달력)만 */
  recent: boolean;
  blue: ColorCondition;
  red: ColorCondition;
}

export const DEFAULT_SETTINGS: FilterSettings = {
  scope: 'main',
  minWhite: 30,
  minSkills: 0,
  minG1: 18,
  g1Scope: 'main',
  recent: true,
  blue: { name: '', minStars: 0 },
  red: { name: '', minStars: 0 },
};

export const LIMITS = { count: 999, colorStars: 9 } as const;

const clampInt = (v: unknown, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(max, Math.max(0, Math.floor(v)))
    : fallback;

function color(v: unknown, names: readonly string[], fallback: ColorCondition): ColorCondition {
  if (!v || typeof v !== 'object') return { ...fallback };
  const o = v as Record<string, unknown>;
  return {
    name: typeof o.name === 'string' && names.includes(o.name) ? o.name : '',
    minStars: clampInt(o.minStars, LIMITS.colorStars, fallback.minStars),
  };
}

/** 저장소에서 읽은 값을 검증한다. 모르는 값은 기본값으로 둔다. */
export function sanitizeSettings(raw: unknown): FilterSettings {
  const d = DEFAULT_SETTINGS;
  if (!raw || typeof raw !== 'object') return structuredClone(d);
  const o = raw as Record<string, unknown>;
  return {
    scope: o.scope === 'total' ? 'total' : 'main',
    minWhite: clampInt(o.minWhite, LIMITS.count, d.minWhite),
    minSkills: clampInt(o.minSkills, LIMITS.count, d.minSkills),
    minG1: clampInt(o.minG1, LIMITS.count, d.minG1),
    g1Scope: o.g1Scope === 'each' ? 'each' : 'main',
    recent: typeof o.recent === 'boolean' ? o.recent : d.recent,
    blue: color(o.blue, BLUE_FACTORS, d.blue),
    red: color(o.red, RED_FACTORS, d.red),
  };
}

/* ───────── 기간 ───────── */

/**
 * 최근 2개월의 시작일(KST 달력). 2026-10-29 → 2026-08-29.
 * 그 달에 같은 날이 없으면 말일로 당긴다(2026-12-31 → 2026-10-31, 2026-04-30 → 2026-02-28).
 */
export function recentCutoff(now: Date | number = Date.now(), months = 2): string {
  const [y, m, d] = kstDate(now).split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 - months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/* ───────── 집계 ───────── */

export interface SummaryRow extends FactorRow {
  /** 세부 분류(사전) */
  category: string;
  white: boolean;
  /** 집계 범위의 별 수 */
  stars: number | null;
}

export interface KindGroup {
  types: number;
  stars: number;
}

export interface FriendSummary {
  record: FriendRecord;
  scope: CountScope;
  rows: SummaryRow[];
  /** 집계 범위에 별이 있는 인자 */
  selected: SummaryRow[];
  /** 모든 줄에 별 표시가 있으면 true. false면 개수 조건은 미확인 */
  complete: boolean;
  byKind: Partial<Record<InvenKind, KindGroup>>;
  whiteTypes: number | null;
  skillTypes: number | null;
  whiteStars: number | null;
}

/**
 * 게시물 집계. 개수는 별 수가 아니라 이름 종류 수다(대표+부모의 같은 이름은 1종).
 * 흰인자 = 공통 스킬 + 경기 + 기타 인자 + 시나리오.
 */
export function summarizeFriend(
  record: FriendRecord,
  classify: FactorClassifier,
  scope: CountScope,
): FriendSummary {
  const rows: SummaryRow[] = record.factors.map((f) => ({
    ...f,
    category: classify(f.name, f.kind),
    white: WHITE_KINDS.has(f.kind),
    stars: scope === 'total' ? f.total : f.main,
  }));
  const complete = rows.every((r) => r.stars !== null);
  const selected = rows.filter((r) => (r.stars ?? 0) > 0);
  const byKind: Partial<Record<InvenKind, KindGroup>> = {};
  for (const r of selected) {
    const g = (byKind[r.kind] ??= { types: 0, stars: 0 });
    g.types++;
    g.stars += r.stars ?? 0;
  }
  const white = selected.filter((r) => r.white);
  return {
    record,
    scope,
    rows,
    selected,
    complete,
    byKind,
    whiteTypes: complete ? white.length : null,
    skillTypes: complete ? selected.filter((r) => r.kind === 'co-sk').length : null,
    whiteStars: complete ? white.reduce((n, r) => n + (r.stars ?? 0), 0) : null,
  };
}

/* ───────── 판정 ───────── */

const hasColor = (c: ColorCondition) => !!c.name || c.minStars > 0;

const meetsColor = (r: SummaryRow, c: ColorCondition) =>
  (!c.name || r.name === c.name) && r.stars !== null && r.stars >= Math.max(1, c.minStars);

const passColor = (s: FriendSummary, kind: InvenKind, c: ColorCondition) =>
  !hasColor(c) || s.rows.some((r) => r.kind === kind && meetsColor(r, c));

/** 집계 범위에 별이 있는 청·적인자. 조건에 맞은 것을 앞에, 그 안에서는 청인자를 앞에 둔다. */
export function colorRows(s: FriendSummary, f: Pick<FilterSettings, 'blue' | 'red'>): SummaryRow[] {
  const of = (kind: InvenKind, c: ColorCondition) =>
    s.selected
      .filter((r) => r.kind === kind)
      .map((row) => ({ row, hit: hasColor(c) && meetsColor(row, c) }));
  const all = [...of('st', f.blue), ...of('ap', f.red)];
  return [...all.filter((x) => x.hit), ...all.filter((x) => !x.hit)].map((x) => x.row);
}

/**
 * 조건 판정. 조건에 필요한 정보가 미확인이면 통과시키지 않는다.
 * @param since 최근 기간 시작일(KST). 빈 문자열이면 기간 제한 없음
 */
export function matchesFriend(s: FriendSummary, f: FilterSettings, since: string): boolean {
  const r = s.record;
  if (f.minWhite > 0 && (s.whiteTypes === null || s.whiteTypes < f.minWhite)) return false;
  if (f.minSkills > 0 && (s.skillTypes === null || s.skillTypes < f.minSkills)) return false;
  if (since && (!r.date || r.date < since)) return false;
  if (f.minG1 > 0) {
    if (r.main.g1Wins === null || r.main.g1Wins < f.minG1) return false;
    if (f.g1Scope === 'each' && r.parents.some((p) => p.g1Wins === null || p.g1Wins < f.minG1))
      return false;
  }
  return passColor(s, 'st', f.blue) && passColor(s, 'ap', f.red);
}
