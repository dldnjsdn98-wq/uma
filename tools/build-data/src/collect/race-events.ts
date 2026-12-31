/**
 * 대회 일정(챔피언스 미팅·리그 오브 히어로스). GameTora 공개 데이터의 시작·종료일만 sources/race-events.json에 쓴다.
 * 일본 회차 번호와 한국 회차 번호가 같아, 일본 날짜로 어느 대회인지 찾고 한국 시작일을 정할 때 쓴다(steps/race-schedule).
 * 한국 챔피언스 미팅은 sources/kr-champions-meetings.json(→ competitions.json)에 있어 여기에는 넣지 않는다.
 *
 *   pnpm --filter @uma/build-data collect race-events
 */
import path from 'node:path';
import { todayKst } from '@uma/data/server-date';
import { SOURCES } from '../paths';
import { stringify, writeFile } from '../util';
import { gametoraDataUrl, politeJson } from './http';

export interface RaceEvent {
  /** 회차(일본·한국 공통) */
  id: number;
  start: string;
  end: string;
}

export interface RaceEventsSource {
  source: string;
  collectedAt: string;
  kr: { loh: RaceEvent[] };
  jp: { cm: RaceEvent[]; loh: RaceEvent[] };
}

async function schedule(name: string): Promise<RaceEvent[]> {
  const items = (await politeJson(await gametoraDataUrl(name), 1500)) as {
    id: number;
    start: number;
    end: number;
  }[];
  return items
    .map((e) => ({ id: e.id, start: todayKst(e.start * 1000), end: todayKst(e.end * 1000) }))
    .sort((a, b) => a.id - b.id);
}

export async function collectRaceEvents(): Promise<void> {
  const out: RaceEventsSource = {
    source: 'https://gametora.com/ko/umamusume/events',
    collectedAt: todayKst(),
    kr: { loh: await schedule('ko/events/league-of-heroes') },
    jp: {
      cm: await schedule('events/champions-meeting'),
      loh: await schedule('events/league-of-heroes'),
    },
  };
  const file = path.join(SOURCES, 'race-events.json');
  writeFile(file, stringify(out, true));
  console.log(
    `race-events: 한국 LOH ${out.kr.loh.length}, 일본 CM ${out.jp.cm.length}·LOH ${out.jp.loh.length} → ${file}`,
  );
}
