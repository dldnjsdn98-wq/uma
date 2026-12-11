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
  segments: { from: number; to: number; kind: 'straight' | 'corner'; label?: string }[];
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
    })),
  ].sort((a, b) => a.from - b.from);
  const markers: RailModel['markers'] = [
    { at: p.recovery.conserveWindow.start, label: m.summary.conserve, tone: 'ink' },
    { at: c.spurtStart, label: m.summary.spurt, tone: 'accent' },
    ...c.uphills.map((u) => ({ at: u.start, label: m.summary.uphill, tone: 'ink' as const })),
  ];
  return { segments, markers };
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
