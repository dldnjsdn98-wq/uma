/**
 * 유튜브 미래시 영상에서 옮긴 대회 코스와 유튜버 의견(FUT-03·03b). 순수 함수(네트워크 없음).
 * 입력은 손으로 적는 sources/future/youtube.json. 가리키는 대회·픽업·일정·코스·카드가 없으면 빌드를 멈춘다.
 * 대회는 일정 id가 아니라 회차(cm44, loh13)로 가리킨다(한국 공지로 확정돼 일정 id가 바뀌어도 이어진다).
 */
import { z } from 'zod';
import {
  FutureOpinionRunner,
  IsoDate,
  NumericId,
  type Competition,
  type FutureEvent,
  type FutureOpinion,
  type FutureOpinionsFile,
  type SourceRef,
} from '@uma/schema/data';
import type { ScheduledRace } from '../steps/race-schedule';

/** 영상 시각 "분:초". 시각을 모르면 null */
const Clock = z
  .string()
  .regex(/^\d+:[0-5]\d$/)
  .nullable();
const RaceId = z.string().regex(/^(cm|loh)\d+$/);

/** 코스 한 건에서 쓰는 값(emitCourses 결과) */
export interface CourseItem {
  trackId: string;
  trackName: string;
  length: number;
  terrain: number;
}

const Video = z
  .object({
    id: z.string(),
    channel: z.string(),
    url: z.string().url(),
    publishedAt: IsoDate,
    /** 영상이 전제하는 계정(예: 추입 계정) */
    basis: z.string().nullable(),
  })
  .strict();

const Course = z
  .object({
    race: RaceId,
    trackId: NumericId,
    distance: z.number().int(),
    ground: z.enum(['turf', 'dirt']),
    video: z.string(),
    at: Clock,
    note: z.string().optional(),
  })
  .strict();

const Opinion = z
  .object({
    race: RaceId.optional(),
    banner: z.string().optional(),
    event: z.string().optional(),
    video: z.string(),
    at: Clock,
    subject: z.string().nullable(),
    text: z.string().nullable(),
    runners: z.array(FutureOpinionRunner),
    /** 영상의 전제와 다를 때만 적는다 */
    basis: z.string().nullable().optional(),
    until: IsoDate.optional(),
  })
  .strict()
  .refine((o) => [o.race, o.banner, o.event].filter(Boolean).length === 1, '대상은 하나만 적는다');

export const YoutubeFile = z
  .object({
    schemaVersion: z.literal(1),
    checkedAt: IsoDate,
    note: z.string(),
    videos: z.array(Video),
    courses: z.array(Course),
    opinions: z.array(Opinion),
  })
  .strict();
export type YoutubeFile = z.infer<typeof YoutubeFile>;

const seconds = (at: string | null): number | null => {
  if (at === null) return null;
  const [m, s] = at.split(':').map(Number) as [number, number];
  return m * 60 + s;
};

function videoOf(file: YoutubeFile, id: string): z.infer<typeof Video> {
  const v = file.videos.find((x) => x.id === id);
  if (!v) throw new Error(`유튜브 의견: 없는 영상 ${id}`);
  return v;
}

const krStart = (x: Pick<FutureEvent, 'dates'>) => x.dates.krDate ?? x.dates.krEstimated;
const raceId = (r: ScheduledRace) => `${r.kind === 'league-of-heroes' ? 'loh' : 'cm'}${r.no}`;

/** 회차 → 일정. 대회 일정은 모두 대회 일정표의 시작일을 쓴다(alignRaceDates) */
const raceEvents = (
  events: readonly FutureEvent[],
  races: readonly ScheduledRace[],
): Map<string, FutureEvent> =>
  new Map(
    races.flatMap((r) => {
      const e = events.find((x) => x.kind === r.kind && krStart(x) === krStart(r));
      return e ? [[raceId(r), e] as const] : [];
    }),
  );

/** 코스가 빈 대회 일정을 채운다: 목표의 대회 목록(competitions.json) → 영상의 일정표. 날짜는 그대로 */
export function fillRaceCourses(
  events: readonly FutureEvent[],
  races: readonly ScheduledRace[],
  competitions: readonly Competition[],
  courses: readonly CourseItem[],
  file: YoutubeFile | null,
): FutureEvent[] {
  const byRace = raceEvents(events, races);
  const fill = new Map<string, Pick<FutureEvent, 'course'> & { sources: SourceRef[] }>();
  for (const c of file?.courses ?? []) {
    const e = byRace.get(c.race);
    if (!e) throw new Error(`유튜브 코스: 없는 대회 ${c.race}`);
    const course = courses.find(
      (x) =>
        x.trackId === c.trackId &&
        x.length === c.distance &&
        x.terrain === (c.ground === 'dirt' ? 2 : 1),
    );
    if (!course)
      throw new Error(`유튜브 코스: 없는 코스 ${c.race} ${c.trackId} ${c.distance} ${c.ground}`);
    const v = videoOf(file!, c.video);
    const at = seconds(c.at);
    fill.set(e.id, {
      course: { trackName: course.trackName, distance: c.distance, ground: c.ground },
      sources: [
        {
          name: `유튜브 ${v.channel} 미래시 영상`,
          url: at === null ? v.url : `${v.url}&t=${at}s`,
          checkedAt: file!.checkedAt,
          ...(c.note ? { note: c.note } : {}),
        },
      ],
    });
  }
  for (const c of competitions) {
    const e = byRace.get(c.id);
    if (!e) continue;
    fill.set(e.id, {
      course: {
        trackName: c.trackName,
        distance: c.distance,
        ground: c.ground === 2 ? 'dirt' : 'turf',
      },
      sources: c.source ? [{ name: '목표의 대회 목록', url: c.source }] : [],
    });
  }
  return events.map((e) => {
    const f = e.course ? undefined : fill.get(e.id);
    return f ? { ...e, course: f.course, sources: [...e.sources, ...f.sources] } : e;
  });
}

/** 유튜버 의견 → future/opinions.json */
export function buildOpinions(
  file: YoutubeFile,
  known: {
    events: readonly FutureEvent[];
    races: readonly ScheduledRace[];
    banners: ReadonlySet<string>;
    cards: ReadonlySet<string>;
  },
): FutureOpinionsFile {
  const byRace = raceEvents(known.events, known.races);
  const eventIds = new Set(known.events.map((e) => e.id));
  const target = (o: YoutubeFile['opinions'][number]): FutureOpinion['target'] => {
    if (o.banner && known.banners.has(o.banner)) return { kind: 'banner', id: o.banner };
    const event = o.race ? byRace.get(o.race)?.id : o.event;
    if (event && eventIds.has(event)) return { kind: 'event', id: event };
    throw new Error(`유튜브 의견: 없는 대상 ${o.race ?? o.banner ?? o.event}`);
  };
  const items = file.opinions.map((o): FutureOpinion => {
    const v = videoOf(file, o.video);
    for (const r of o.runners)
      if (r.cardId && !known.cards.has(r.cardId))
        throw new Error(`유튜브 의견: 없는 카드 ${r.cardId} ${r.name}`);
    return {
      target: target(o),
      videoId: v.id,
      at: seconds(o.at),
      subject: o.subject,
      text: o.text,
      runners: o.runners,
      basis: o.basis === undefined ? v.basis : o.basis,
      until: o.until ?? null,
    };
  });
  return {
    schemaVersion: 1,
    meta: {
      sources: file.videos.map((v) => ({
        name: `유튜브 ${v.channel} 미래시 영상`,
        url: v.url,
        checkedAt: file.checkedAt,
      })),
      notes: [file.note],
    },
    videos: file.videos.map(({ id, channel, url, publishedAt }) => ({
      id,
      channel,
      url,
      publishedAt,
    })),
    items,
  };
}
