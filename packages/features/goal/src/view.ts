/**
 * 화면용 순수 변환: 프로필 → 요약 문구, 코스 레일 값, 목록 행.
 */
import { normalizeText } from '@uma/core';
import type { SkillEntry, SkillIndex } from '@uma/domain/skills';
import type { GoalProfile, SkillGrade, SkillValuation, Span } from '@uma/schema/goal';
import { m } from './messages.ts';

/** "한신 잔디 2200m, 우회전, 여름, 맑음" */
export function raceSummary(p: GoalProfile): string {
  const r = p.race;
  const track = p.course.trackName ?? '';
  const parts = [
    `${track} ${m.grounds[r.ground] ?? ''} ${r.distance}m`.replace(/\s+/g, ' ').trim(),
    m.distanceTypes[p.course.distanceType],
    r.turn ? m.turns[r.turn] : null,
    r.season ? m.seasons[r.season] : null,
    r.weather ? m.weathers[r.weather] : null,
    r.condition ? m.conditions[r.condition] : null,
  ];
  return parts.filter(Boolean).join(', ');
}

export interface RailModel {
  segments: {
    from: number;
    to: number;
    kind: 'straight' | 'corner';
    label?: string;
    short?: string;
  }[];
  /** 오르막·내리막(코너·직선 띠 위 얇은 띠, UI/UX #16) */
  slopes: { from: number; to: number; kind: 'uphill' | 'downhill' }[];
  markers: { at: number; label: string; tone?: 'ink' | 'accent' }[];
}

export function courseRail(p: GoalProfile): RailModel {
  const c = p.course;
  const segments: RailModel['segments'] = [
    ...c.straights.map((s) => ({ from: s.start, to: s.end, kind: 'straight' as const })),
    ...c.corners.map((s) => ({
      from: s.start,
      to: s.end,
      kind: 'corner' as const,
      label: m.summary.corner(s.number),
      short: String(s.number),
    })),
  ].sort((a, b) => a.from - b.from);
  const markers: RailModel['markers'] = [
    { at: p.recovery.conserveWindow.start, label: m.summary.conserve, tone: 'ink' },
    { at: c.spurtStart, label: m.summary.spurt, tone: 'accent' },
  ];
  // 오르막은 깃발 대신 구간 띠로 그린다(깃발은 판정·종반 같은 지점 표지만)
  const slopes: RailModel['slopes'] = [
    ...c.uphills.map((u) => ({ from: u.start, to: u.end, kind: 'uphill' as const })),
    ...c.downhills.map((d) => ({ from: d.start, to: d.end, kind: 'downhill' as const })),
  ].sort((a, b) => a.from - b.from);
  return { segments, slopes, markers };
}

export interface SkillRow {
  v: SkillValuation;
  entry: SkillEntry;
  name: string;
  searchKey: string;
}

export function skillRows(p: GoalProfile, index: SkillIndex): SkillRow[] {
  const out: SkillRow[] = [];
  for (const v of p.skills) {
    const entry = index.byId(v.skillId);
    if (!entry) continue;
    out.push({ v, entry, name: entry.name, searchKey: entry.searchKey });
  }
  return out;
}

export interface RowFilter {
  query: string;
  grades: ReadonlySet<SkillGrade>;
  includeUnlocalized: boolean;
}

export function filterSkillRows(rows: readonly SkillRow[], f: RowFilter): SkillRow[] {
  const q = normalizeText(f.query);
  return rows.filter(
    (r) =>
      (f.grades.size === 0 || f.grades.has(r.v.grade)) &&
      (f.includeUnlocalized || r.entry.localized || r.v.grade === 'required') &&
      (!q || r.searchKey.includes(q)),
  );
}

/** 핵심 스킬 상위 N개(필수 + 핵심, 한국어 명칭 우선) */
/**
 * 화면에 보이는 순위: 순위가 있는 스킬 중 한국에 나온 것(필수는 늘)만 순서대로 1부터.
 * 프로필 순위(rank)는 미출시 스킬도 세어 표에서 3위가 빠진 것처럼 보이므로 쓰지 않는다.
 * 미출시 스킬(목록에서 '미출시 포함'으로 볼 때)은 번호가 없다.
 */
export function shownRanks(rows: readonly SkillRow[]): Map<string, number> {
  const ranked = rows
    .filter((r) => r.v.rank != null && (r.entry.localized || r.v.grade === 'required'))
    .sort((a, b) => a.v.rank! - b.v.rank!);
  return new Map(ranked.map((r, i) => [r.v.skillId, i + 1]));
}

export function topSkills(rows: readonly SkillRow[], n = 10): SkillRow[] {
  return rows.filter((r) => r.v.grade === 'required' || r.v.grade === 'core').slice(0, n);
}

/** 발동 구간 문구: "1467–2200m" 여러 개는 쉼표 */
export function zoneText(zones: readonly Span[], distance: number): string {
  if (zones.length === 0) return '';
  if (zones.length === 1 && zones[0]!.start <= 0 && zones[0]!.end >= distance) return '전 구간';
  return zones.map((z) => `${Math.round(z.start)}–${Math.round(z.end)}m`).join(', ');
}

export const GRADE_TONE: Record<SkillGrade, 'accent' | 'ok' | 'neutral' | 'warn'> = {
  required: 'accent',
  core: 'ok',
  nice: 'neutral',
  none: 'neutral',
};
