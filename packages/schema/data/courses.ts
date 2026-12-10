import { z } from 'zod';
import { FileMeta, NumericId } from './common';

const Range = z.object({ start: z.number(), end: z.number() }).strict();

/** courses/{courseKey}.json: 코스 형상(GOAL-02). courseKey = 코스 id */
export const Course = z
  .object({
    courseKey: NumericId,
    trackId: NumericId,
    trackName: z.string(),
    length: z.number().int(),
    /** 거리 구분 원본 코드(1 단거리, 2 마일, 3 중거리, 4 장거리) */
    distanceCategory: z.number().int(),
    /** 1=잔디, 2=더트 */
    terrain: z.number().int(),
    /** 1=우(시계), 2=좌, 4=직선 등 원본 코드 */
    turn: z.number().int(),
    /** 1=내, 2=외 등 원본 코드 */
    inout: z.number().int(),
    corners: z.array(Range.extend({ number: z.number().int() })),
    straights: z.array(Range.extend({ frontType: z.number().int() })),
    slopes: z.array(Range.extend({ slope: z.number() })),
    phases: z.array(Range.extend({ id: z.number().int() })),
    laps: z.array(Range.extend({ lap: z.number().int() })),
    positionKeepEnd: z.number().nullable(),
    spurtStart: z
      .object({ lap: z.number().int(), meters: z.number(), location: z.array(z.string()) })
      .strict()
      .nullable(),
    /** 스탯 보정 대상(원본 코드 1~5 = 스피드~지능) */
    statThresholds: z.array(z.number().int()),
    noMansLand: z.array(z.unknown()),
    overlaps: z.array(z.string()),
    terrainChanges: z.array(z.unknown()),
  })
  .strict();
export type Course = z.infer<typeof Course>;

export const CourseFile = z
  .object({ schemaVersion: z.literal(1), meta: FileMeta, course: Course })
  .strict();
export type CourseFile = z.infer<typeof CourseFile>;

/** courses/index.json: 경기장·코스 목록 */
export const CoursesIndex = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    tracks: z.array(
      z.object({ trackId: NumericId, name: z.string(), nameJa: z.string().nullable() }).strict(),
    ),
    items: z.array(
      z
        .object({
          courseKey: NumericId,
          trackId: NumericId,
          length: z.number().int(),
          terrain: z.number().int(),
          turn: z.number().int(),
          inout: z.number().int(),
          distanceCategory: z.number().int(),
          file: z.string(),
        })
        .strict(),
    ),
  })
  .strict();
export type CoursesIndex = z.infer<typeof CoursesIndex>;
