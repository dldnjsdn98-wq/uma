/**
 * 스킬 발동 구간 지도(GOAL-02): 조건식의 위치 조건을 코스 위 구간(미터)으로 바꾼다.
 * 분기(@)는 합집합, 항(&)은 교집합. 위치와 무관한 항은 구간을 줄이지 않는다.
 */
import type { CourseAnalysis, Span } from '@uma/schema/goal';
import { parseCondition, type Term } from '../conditions/index.ts';

/** 한 펄롱(m). 게임은 출발부터 200m씩 0에서 센다: furlong==1 = 2펄롱째 = 200~400m */
const FURLONG = 200;

type Op = '==' | '!=' | '>=' | '<=' | '>' | '<';

/** 발동 구간 지도로 바꾸는 위치 조건 키(근거 표시에서 "레이스 중 조건"으로 따로 세지 않는다) */
export const ZONE_KEYS: ReadonlySet<string> = new Set([
  'phase',
  'phase_random',
  'phase_firsthalf',
  'phase_firsthalf_random',
  'phase_laterhalf',
  'phase_laterhalf_random',
  'phase_firstquarter',
  'phase_firstquarter_random',
  'phase_corner_random',
  'phase_straight_random',
  'phase_first_half_straight_random',
  'phase_latter_half_straight_random',
  'distance_rate',
  'distance_rate_after_random',
  'remain_distance',
  'furlong',
  'is_lastspurt',
  'corner',
  'corner_random',
  'all_corner_random',
  'is_finalcorner',
  'is_finalcorner_laterhalf',
  'is_finalcorner_random',
  'straight_random',
  'is_straight',
  'is_last_straight',
  'is_last_straight_onetime',
  'last_straight_random',
  'slope',
  'up_slope_random',
  'up_slope_random_later_half',
  'down_slope_random',
]);

/** 겹치는 구간을 합치고 정렬한다 */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const sorted = spans.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out.at(-1);
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ start: s.start, end: s.end });
  }
  return out;
}

export function intersectSpans(a: readonly Span[], b: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const x of a)
    for (const y of b) {
      const start = Math.max(x.start, y.start);
      const end = Math.min(x.end, y.end);
      if (end > start) out.push({ start, end });
    }
  return mergeSpans(out);
}

export const spanLength = (spans: readonly Span[]) =>
  spans.reduce((n, s) => n + (s.end - s.start), 0);

const cmp = (a: number, op: Op, b: number) =>
  op === '=='
    ? a === b
    : op === '!='
      ? a !== b
      : op === '>='
        ? a >= b
        : op === '<='
          ? a <= b
          : op === '>'
            ? a > b
            : a < b;

/**
 * 위치 조건 키 하나 → 구간. 위치 조건이 아니거나 추정 코스라 모르면 null(제약 없음).
 * branch는 이 항이 든 갈래 전체
 */
function termSpans(t: Term, c: CourseAnalysis, branch: readonly Term[]): Span[] | null {
  if (t.kind !== 'compare') return null;
  const { key, op, value } = t;
  const L = c.distance;
  /** 값에 맞는 레이스 구간(phase)의 from~to 비율만큼 */
  const phase = (from = 0, to = 1): Span[] =>
    c.phases
      .filter((p) => cmp(p.id, op as Op, value))
      .map(({ start, end }) => ({
        start: start + (end - start) * from,
        end: start + (end - start) * to,
      }));
  const corners = (pred: (n: number) => boolean) => c.corners.filter((k) => pred(k.number));
  const straightsOrGaps = (): Span[] =>
    c.straights.length > 0 ? [...c.straights] : complement(c.corners, L);
  /** 추정 코스는 직선·코너를 모르므로 구간까지만 좁힌다 */
  const within = (spans: Span[], place: () => readonly Span[]) =>
    c.estimated ? spans : intersectSpans(spans, place());
  switch (key) {
    case 'phase':
    case 'phase_random':
      return phase();
    case 'phase_firsthalf':
    case 'phase_firsthalf_random':
      return phase(0, 1 / 2);
    case 'phase_laterhalf':
    case 'phase_laterhalf_random':
      return phase(1 / 2, 1);
    case 'phase_firstquarter':
    case 'phase_firstquarter_random':
      return phase(0, 1 / 4);
    case 'phase_corner_random':
      return within(phase(), () => c.corners);
    case 'phase_straight_random':
      return within(phase(), straightsOrGaps);
    case 'phase_first_half_straight_random':
      return within(phase(0, 1 / 2), straightsOrGaps);
    case 'phase_latter_half_straight_random':
      return within(phase(1 / 2, 1), straightsOrGaps);
    case 'distance_rate':
    case 'distance_rate_after_random': {
      const at = (L * value) / 100;
      if (key === 'distance_rate_after_random' || op === '>=' || op === '>')
        return [{ start: at, end: L }];
      if (op === '<=' || op === '<') return [{ start: 0, end: at }];
      return [{ start: at, end: Math.min(L, at + L / 100) }];
    }
    case 'remain_distance': {
      const at = L - value;
      if (op === '<=' || op === '<') return [{ start: Math.max(0, at), end: L }];
      if (op === '>=' || op === '>') return [{ start: 0, end: Math.max(0, at) }];
      return [{ start: Math.max(0, at), end: Math.min(L, at + 10) }];
    }
    case 'furlong':
      return Array.from({ length: Math.ceil(L / FURLONG) }, (_, i) => i)
        .filter((i) => cmp(i, op as Op, value))
        .map((i) => ({ start: i * FURLONG, end: Math.min(L, (i + 1) * FURLONG) }));
    case 'is_lastspurt':
      return value === 1 ? [{ start: c.spurtStart, end: L }] : [{ start: 0, end: c.spurtStart }];
    case 'corner':
    case 'corner_random': {
      if (c.estimated) return null;
      // 직선 목록에는 출발 직후 등이 빠진 코스가 있다(D326). 이 조건은 "코너가 아님"이라 코너의 나머지를 쓴다
      if (value === 0 && op === '==') return complement(c.corners, L);
      if ((value === 0 && op === '!=') || (op === '>=' && value <= 1)) return [...c.corners];
      return corners((n) => cmp(n, op as Op, value));
    }
    case 'all_corner_random':
      return c.estimated ? null : [...c.corners];
    case 'is_finalcorner':
      if (c.estimated) return null;
      if (!c.finalCorner) return value === 1 ? afterNoCorner(c, branch) : [{ start: 0, end: L }];
      return value === 1
        ? [{ start: c.finalCorner.start, end: L }]
        : [{ start: 0, end: c.finalCorner.start }];
    case 'is_finalcorner_laterhalf':
      if (c.estimated || value !== 1) return null;
      if (!c.finalCorner) return [];
      return [{ start: (c.finalCorner.start + c.finalCorner.end) / 2, end: L }];
    case 'is_finalcorner_random':
      if (c.estimated) return null;
      return c.finalCorner ? [c.finalCorner] : [];
    case 'straight_random':
    case 'is_straight':
      if (c.estimated) return null;
      return value === 1 ? straightsOrGaps() : [...c.corners];
    case 'is_last_straight':
    case 'is_last_straight_onetime':
    case 'last_straight_random':
      if (c.estimated) return null;
      return c.lastStraight ? [c.lastStraight] : [];
    case 'straight_front_type':
      return null;
    case 'slope':
      if (c.estimated) return null;
      if (op !== '==') return null;
      return value === 1 ? [...c.uphills] : value === 2 ? [...c.downhills] : null;
    case 'up_slope_random':
      return c.estimated ? null : [...c.uphills];
    case 'up_slope_random_later_half':
      return within([{ start: L / 2, end: L }], () => c.uphills);
    case 'down_slope_random':
      return c.estimated ? null : [...c.downhills];
    default:
      return null;
  }
}

/**
 * 코너가 없는 코스(니가타 1000m)의 `is_finalcorner==1`: "최종 코너 뒤 직선"(`corner==0`과 함께)만 최종 직선에서 발동한다.
 * 이 코스의 실측 마신차가 그렇다: `corner==0`이 붙은 스킬만 값이 있고, 코너가 필요하거나 `corner`가 없는 스킬은 없다(D257).
 */
function afterNoCorner(c: CourseAnalysis, branch: readonly Term[]): Span[] {
  const straight = branch.some(
    (t) => t.kind === 'compare' && t.key === 'corner' && t.op === '==' && t.value === 0,
  );
  return straight && c.lastStraight ? [c.lastStraight] : [];
}

function complement(spans: readonly Span[], L: number): Span[] {
  const out: Span[] = [];
  let at = 0;
  for (const s of mergeSpans(spans)) {
    if (s.start > at) out.push({ start: at, end: s.start });
    at = Math.max(at, s.end);
  }
  if (at < L) out.push({ start: at, end: L });
  return out;
}

/** 조건식 하나(분기 포함)의 발동 구간 */
export function conditionZones(expr: string, course: CourseAnalysis): Span[] {
  const L = course.distance;
  const out: Span[] = [];
  for (const branch of parseCondition(expr).branches) {
    let zone: Span[] = [{ start: 0, end: L }];
    for (const term of branch) {
      const s = termSpans(term, course, branch);
      if (s) zone = intersectSpans(zone, s);
      if (zone.length === 0) break;
    }
    out.push(...zone);
  }
  return mergeSpans(out);
}

/** 스킬의 발동 구간: 조건 묶음별 구간의 합집합(사전 조건은 위치를 정하지 않는다고 본다) */
export function skillZones(
  groups: readonly { condition: string }[],
  course: CourseAnalysis,
): Span[] {
  if (groups.length === 0) return [{ start: 0, end: course.distance }];
  return mergeSpans(groups.flatMap((g) => conditionZones(g.condition, course)));
}
