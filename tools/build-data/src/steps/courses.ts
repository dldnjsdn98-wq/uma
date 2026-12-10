import type { Course } from '@uma/schema/data';
import { numericSort, sid } from '../util';

export function buildCourses(
  tracks: { id: string; courses: any[] }[],
  trackNames: Map<string, string>,
): Course[] {
  const out: Course[] = [];
  for (const t of tracks) {
    for (const c of t.courses) {
      out.push({
        courseKey: sid(c.id),
        trackId: t.id,
        trackName: trackNames.get(t.id) ?? t.id,
        length: c.length,
        distanceCategory: c.distance,
        terrain: c.terrain,
        turn: c.turn,
        inout: c.inout,
        corners: c.corners.map((x: any) => ({ start: x.start, end: x.end, number: x.number })),
        straights: c.straights.map((x: any) => ({
          start: x.start,
          end: x.end,
          frontType: x.frontType,
        })),
        slopes: c.slopes.map((x: any) => ({ start: x.start, end: x.end, slope: x.slope })),
        phases: c.phases.map((x: any) => ({ start: x.start, end: x.end, id: x.id })),
        laps: c.laps.map((x: any) => ({ start: x.start, end: x.end, lap: x.lap })),
        positionKeepEnd: c.positionKeepEnd ?? null,
        spurtStart: c.spurtStart
          ? {
              lap: c.spurtStart.lap,
              meters: c.spurtStart.meters,
              location: [...c.spurtStart.location],
            }
          : null,
        statThresholds: [...c.statThresholds],
        noMansLand: [...c.noMansLand],
        overlaps: [...c.overlaps],
        terrainChanges: [...c.terrainChanges],
      });
    }
  }
  return out.sort((a, b) => numericSort(a.courseKey, b.courseKey));
}
