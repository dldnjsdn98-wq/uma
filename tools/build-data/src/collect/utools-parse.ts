/**
 * u-tools(ウマ娘.攻略.tools) 코스별 스킬 효과 페이지 파서.
 * 페이지는 Next.js RSC 페이로드(`self.__next_f.push([1, "…"])`)에 데이터를 싣는다.
 * 줄마다 `id:JSON` 레코드이고, 그 안에서 `{ typeId, course, effectData, defaultVt, skills }` 루트를 찾는다.
 */

export const UTOOLS_BASE = 'https://xn--gck1f423k.xn--1bvt37a.tools';

/** 각질 → 페이지 slug */
export const UTOOLS_STYLES = [
  ['1', 'runner'],
  ['2', 'leader'],
  ['3', 'betweener'],
  ['4', 'chaser'],
] as const;

export const effectsUrl = (courseId: string, slug: string) =>
  `${UTOOLS_BASE}/race/courses/${courseId}/effects/${slug}`;

export interface UtoolsCourse {
  id: number;
  distance: number;
  raceTrackId: number;
  ground: number;
}

/** [skillId, 마신, 기본 pt|null, 하위 스킬 [단계, id, pt][]] */
export type UtoolsRow = [string, number, number | null, [number, string, number][]];

export interface UtoolsPage {
  course: UtoolsCourse;
  /** 기준 주행 곡선(defaultVt): [시간, 속도, 위치][] */
  baseline: number[][];
  rows: UtoolsRow[];
}

function rscRecords(html: string): unknown[] {
  const chunks: string[] = [];
  for (const m of html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)) {
    try {
      const v = JSON.parse(m[1]!) as unknown[];
      if (typeof v[1] === 'string') chunks.push(v[1]);
    } catch {
      /* 데이터가 아닌 조각 */
    }
  }
  const out: unknown[] = [];
  for (const line of chunks.join('').split('\n')) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    try {
      out.push(JSON.parse(line.slice(i + 1)));
    } catch {
      /* JSON이 아닌 레코드(모듈 참조 등) */
    }
  }
  return out;
}

function walk(x: unknown, all: Record<string, unknown>[]): void {
  if (!x || typeof x !== 'object') return;
  all.push(x as Record<string, unknown>);
  for (const v of Object.values(x)) if (v && typeof v === 'object') walk(v, all);
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 페이지에서 루트·스킬 행을 뽑는다. 구조가 다르면 null(추측으로 채우지 않는다). */
export function parseEffectsPage(html: string, slug: string): UtoolsPage | null {
  const all: Record<string, unknown>[] = [];
  walk(rscRecords(html), all);
  const root = all.find((x) => x.typeId === slug && x.course && x.effectData);
  if (!root) return null;
  const c = root.course as Record<string, unknown>;
  const course = {
    id: num(c.id),
    distance: num(c.distance),
    raceTrackId: num(c.raceTrackId),
    ground: num(c.ground),
  };
  if (Object.values(course).some((v) => v === null)) return null;
  const baseline = Array.isArray(root.defaultVt) ? (root.defaultVt as number[][]) : [];

  const seen = new Map<string, UtoolsRow>();
  for (const holder of all) {
    if (!Array.isArray(holder.skills)) continue;
    for (const s of holder.skills as Record<string, unknown>[]) {
      const id = num(s?.id);
      const lengths = num(s?.expectedEffect);
      if (id === null || lengths === null) continue;
      const key = String(id);
      if (seen.has(key)) continue;
      const lower = Object.entries((s.lowerSkillIPtMap ?? {}) as Record<string, any>)
        .map(
          ([step, v]) => [Number(step), String(v?.id), Number(v?.pt)] as [number, string, number],
        )
        .filter(
          ([step, lid, pt]) => Number.isInteger(step) && /^\d+$/.test(lid) && Number.isFinite(pt),
        )
        .sort((a, b) => a[0] - b[0]);
      seen.set(key, [key, lengths, num(s.needSkillPoint), lower]);
    }
  }
  const rows = [...seen.values()].sort((a, b) => Number(a[0]) - Number(b[0]));
  return { course: course as UtoolsCourse, baseline, rows };
}
