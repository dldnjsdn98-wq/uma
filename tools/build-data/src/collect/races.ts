/**
 * 레이스 목록(T06 목표 레이스 고르기). GameTora 공개 데이터 races·race_instances·ko/race-fans를 받아
 * 필요한 필드만 sources/races.json에 쓴다. build는 이 스냅숏만 읽는다(오프라인·결정적).
 */
import path from 'node:path';
import { todayKst } from '@uma/data/server-date';
import { SOURCES } from '../paths';
import { stringify, writeFile } from '../util';
import { gametoraDataUrl, politeJson } from './http';

const RACES_SOURCE_PAGE = 'https://gametora.com/ko/umamusume/races';

export interface RacesSource {
  source: string;
  collectedAt: string;
  races: {
    id: number;
    name_ko: string;
    name_ja: string;
    grade: number;
    track: number;
    course_id: number;
    terrain: number;
    distance: number;
    direction: number;
    did_not_exist?: string;
    unreleased_servers?: string[];
    alts?: number;
  }[];
  /** 육성 일정. race = races[].id */
  instances: {
    race: number;
    year: number;
    month: number;
    half: number;
    fans_needed: number;
    fans_gain: number;
  }[];
  /** 한국판 팬 표: fans_gain의 id → 1착의 팬 수 */
  fansFirst: Record<string, number>;
}

export async function collectRaces(): Promise<void> {
  const races = (await politeJson(await gametoraDataUrl('races'), 1500)) as any[];
  const inst = (await politeJson(await gametoraDataUrl('race_instances'), 1500)) as any[];
  const fans = (await politeJson(await gametoraDataUrl('ko/race-fans'), 1500)) as any[];
  const out: RacesSource = {
    source: RACES_SOURCE_PAGE,
    collectedAt: todayKst(),
    races: races
      .map((r) => ({
        id: r.id,
        name_ko: r.name_ko,
        name_ja: r.name_ja,
        grade: r.grade,
        track: r.track,
        course_id: r.course_id,
        terrain: r.terrain,
        distance: r.distance,
        direction: r.direction,
        ...(r.did_not_exist ? { did_not_exist: r.did_not_exist } : {}),
        ...(r.unreleased_servers ? { unreleased_servers: r.unreleased_servers } : {}),
        ...(r.alts?.length ? { alts: r.alts.length } : {}),
      }))
      .sort((a, b) => a.id - b.id),
    instances: inst
      .filter((x) => x.instance != null)
      .map((x) => ({
        race: x.instance,
        year: x.year,
        month: x.month,
        half: x.half,
        fans_needed: x.fans_needed,
        fans_gain: x.fans_gain,
      }))
      .sort((a, b) => a.race - b.race || a.year - b.year || a.month - b.month || a.half - b.half),
    fansFirst: Object.fromEntries(
      fans.map((x) => [x.id, x.fans.find((f: any) => f.order === 1).fans]),
    ),
  };
  const file = path.join(SOURCES, 'races.json');
  writeFile(file, stringify(out, true));
  console.log(`races: 레이스 ${out.races.length}, 일정 ${out.instances.length} → ${file}`);
}
