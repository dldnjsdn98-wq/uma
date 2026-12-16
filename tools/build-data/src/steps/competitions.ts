import type { Competition } from '@uma/schema/data';
import { todayKst } from '@uma/data/server-date';
import { cmpStr, sid } from '../util';

interface Track {
  id: string;
  courses: any[];
}

export function findCourseKey(
  tracks: Track[],
  trackId: string,
  distance: number,
  ground: number,
): string {
  const hits = tracks
    .filter((t) => t.id === trackId)
    .flatMap((t) => t.courses)
    .filter((c) => c.length === distance && c.terrain === ground);
  if (hits.length !== 1)
    throw new Error(
      `코스를 하나로 정할 수 없습니다: track ${trackId} ${distance}m ground ${ground} (${hits.length}건)`,
    );
  return sid(hits[0].id);
}

/**
 * 대회 매니페스트: GameTora 한국 서버 챔피언스 미팅 일정 + legacy events.json(공식 공지 확인분·금지 스킬·예상 대회).
 * 스냅숏 수집일 이후에 시작하는 GameTora 일정은 예상(estimated)으로 둔다. legacy에 있는 항목은 legacy 값이 우선.
 */
export function buildCompetitions(
  legacyEvents: any,
  krCms: { collectedAt: string; items: any[] },
  tracks: Track[],
  trackNames: Map<string, string>,
): Competition[] {
  const out = new Map<string, Competition>();
  for (const e of krCms.items) {
    const id = `cm${e.id}`;
    const start = todayKst(e.start * 1000);
    const end = todayKst(e.end * 1000);
    const estimated = start > krCms.collectedAt;
    const r = e.race;
    const trackId = sid(r.track);
    out.set(id, {
      id,
      kind: 'cm',
      name: `${Number(start.slice(5, 7))}월 챔피언스 미팅 ${e.name}${estimated ? ' (예상)' : ''}`,
      status: estimated ? 'estimated' : 'confirmed',
      dates: {
        krDate: estimated ? null : start,
        krEstimated: estimated ? start : null,
        jpDate: null,
      },
      endKr: end,
      courseKey: findCourseKey(tracks, trackId, r.distance, r.ground),
      trackId,
      trackName: trackNames.get(trackId) ?? trackId,
      distance: r.distance,
      ground: r.ground,
      turn: r.turn,
      season: r.season ?? null,
      weather: r.weather ?? null,
      condition: r.condition ?? null,
      banned: [],
      banPolicy: null,
      recommendedByStyle: {},
      note: estimated ? 'GameTora 한국 서버 예정 일정 기반 예상 · 공식 공지 미확인' : null,
      guideNote: null,
      source: 'https://gametora.com/ko/umamusume/events',
      guideUrl: null,
    });
  }
  for (const e of legacyEvents.events) {
    const confirmed = e.status === 'confirmed';
    const trackId = sid(e.track);
    const kind = e.kind === 'cm' || e.kind === 'loh' ? e.kind : 'other';
    out.set(e.id, {
      id: e.id,
      kind,
      name: e.name,
      status: confirmed ? 'confirmed' : 'estimated',
      dates: {
        krDate: confirmed ? e.start : null,
        krEstimated: confirmed ? null : e.start,
        jpDate: null,
      },
      endKr: e.end ?? null,
      courseKey:
        e.course?.id != null
          ? sid(e.course.id)
          : findCourseKey(tracks, trackId, e.distance, e.ground),
      trackId,
      trackName: trackNames.get(trackId) ?? e.trackName,
      distance: e.distance,
      ground: e.ground,
      turn: e.turn,
      season: e.season ?? null,
      weather: e.weather ?? null,
      condition: e.condition ?? null,
      banned: [...(e.banned ?? [])],
      banPolicy: e.banPolicy
        ? {
            name: e.banPolicy.name,
            source: e.banPolicy.source ?? null,
            checkedAt: e.banPolicy.checkedAt ?? null,
            inheritedOnly: [...(e.banPolicy.inheritedOnly ?? [])],
            exemptOriginalUniqueAndEvolution: Boolean(e.banPolicy.exemptOriginalUniqueAndEvolution),
            notice: e.banPolicy.notice ?? null,
            // 원본에 플래그가 없으면 정책 이름("디버프 없음" 등)으로 정한다(T05: 판정은 이 플래그를 먼저 본다)
            forbidsDebuff:
              typeof e.banPolicy.forbidsDebuff === 'boolean'
                ? e.banPolicy.forbidsDebuff
                : /디버프/.test(e.banPolicy.name),
          }
        : null,
      recommendedByStyle: { ...(e.recommendedByStyle ?? {}) },
      note: e.note ?? null,
      guideNote: e.guideNote ?? null,
      source: e.source ?? null,
      guideUrl: e.guide ?? null,
    });
  }
  const key = (c: Competition) => c.dates.krDate ?? c.dates.krEstimated ?? '';
  return [...out.values()].sort((a, b) => cmpStr(key(a), key(b)) || cmpStr(a.id, b.id));
}
