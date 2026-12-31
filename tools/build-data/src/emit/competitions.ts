/** 대회 매니페스트: competitions */
import * as S from '@uma/schema/data';
import type { Competition } from '@uma/schema/data';
import { buildCompetitions } from '../steps/competitions';
import { applyOverrides } from '../steps/overrides';
import { GT, legacy, source, type BuildContext } from './context';

export function emitCompetitions(
  { emit, warnings, overrides }: BuildContext,
  racetracks: any,
  trackNames: Map<string, string>,
  courseKeys: ReadonlySet<string>,
): Competition[] {
  const krCms = source('kr-champions-meetings.json');
  const events = legacy('events.json');
  const competitions = buildCompetitions(events, krCms, racetracks.tracks, trackNames);
  applyOverrides(overrides, { competition: competitions }, warnings);
  for (const c of competitions)
    if (!courseKeys.has(c.courseKey)) throw new Error(`대회 ${c.id}: 없는 코스 ${c.courseKey}`);
  emit(
    'competitions.json',
    S.CompetitionsFile,
    {
      schemaVersion: 1,
      meta: {
        sources: [
          {
            name: `${GT} 한국 서버 챔피언스 미팅 일정`,
            url: krCms.source,
            checkedAt: krCms.collectedAt,
          },
          {
            name: '카카오게임즈 공식 안내(금지 스킬)·legacy events.json',
            checkedAt: events.checkedAt,
          },
        ],
        notes: ['날짜는 한국 서버(KST). status=estimated는 공식 공지 전 예상 일정'],
      },
      items: competitions,
    },
    { pretty: true },
  );
  return competitions;
}
