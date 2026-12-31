/** 코스와 레이스 목록: courses/*, races */
import * as S from '@uma/schema/data';
import type { FileMeta } from '@uma/schema/data';
import { coursePath } from '@uma/data';
import type { RacesSource } from '../collect/races';
import { buildCourses } from '../steps/courses';
import { addRaceAliases, buildRaces } from '../steps/races';
import { GT, source, type BuildContext } from './context';

type CoursesOutput = ReturnType<typeof buildCourses>;

export function emitCourses(
  { emit }: BuildContext,
  racetracks: any,
  tracksSrc: any,
  trackNames: Map<string, string>,
): CoursesOutput {
  const courses = buildCourses(racetracks.tracks, trackNames);
  const courseMeta: FileMeta = {
    sources: [
      { name: `${GT} 경기장 코스`, url: racetracks.source, checkedAt: racetracks.collectedAt },
    ],
  };
  for (const c of courses) {
    emit(
      coursePath(c.courseKey),
      S.CourseFile,
      { schemaVersion: 1, meta: courseMeta, course: c },
      { items: null },
    );
  }
  emit('courses/index.json', S.CoursesIndex, {
    schemaVersion: 1,
    meta: {
      ...courseMeta,
      notes: [
        '경기장 한국어 이름은 GameTora 스킬 명칭에서 추출. verified=false인 경기장은 한국 미출시 임시 표기',
      ],
    },
    tracks: tracksSrc.items.map((t: any) => ({
      trackId: t.trackId,
      name: t.name,
      nameJa: t.nameJa,
    })),
    items: courses.map((c) => ({
      courseKey: c.courseKey,
      trackId: c.trackId,
      length: c.length,
      terrain: c.terrain,
      turn: c.turn,
      inout: c.inout,
      distanceCategory: c.distanceCategory,
      file: coursePath(c.courseKey),
    })),
  });
  return courses;
}

/** 레이스 목록(T06) */
export function emitRaces({ emit }: BuildContext, courses: CoursesOutput): void {
  const racesSrc = source('races.json') as RacesSource;
  const races = buildRaces(
    racesSrc,
    new Map(courses.map((c) => [c.courseKey, { trackId: c.trackId, length: c.length }])),
  );
  emit('races.json', S.RacesFile, {
    schemaVersion: 1,
    meta: {
      sources: [
        {
          name: `${GT} 레이스 목록·육성 일정`,
          url: racesSrc.source,
          checkedAt: racesSrc.collectedAt,
        },
      ],
      notes: races.notes,
    },
    items: addRaceAliases(races.items, source('race-aliases.json')),
  });
}
