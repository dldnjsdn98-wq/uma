/**
 * 육성마별 팬 수 목표(T25). GameTora 육성 일정 career-calendar의 objectives에서 팬 수 목표만 sources/fan-goals.json에 쓴다.
 * 시나리오가 목표를 따로 정하는지(routes)는 sources/scenarios.json의 ownGoals에 손으로 적고, 다르면 여기서 멈춘다.
 */
import path from 'node:path';
import { todayKst } from '@uma/data/server-date';
import { SOURCES } from '../paths';
import { readJson, stringify, writeFile } from '../util';
import { gametoraDataUrl, politeJson } from './http';

/** 목표 종류: 3 = 팬 수 모으기(value = 총 팬 수) */
const FAN_GOAL = 3;
/** GameTora 시나리오 번호 → scenarios.json id(목표를 따로 정하는 것만) */
const OWN_GOALS: Record<number, string> = { 4: 'climax', 6: 'larc', 13: 'beyond-dreams' };

export interface FanGoalsSource {
  source: string;
  collectedAt: string;
  items: { character: number; goals: { turn: number; fans: number }[] }[];
}

export async function collectFanGoals(): Promise<void> {
  const cal = (await politeJson(await gametoraDataUrl('career-calendar'), 1500)) as any;
  const own = [...new Set<number>(cal.routes.map((r: any) => r.scenario ?? 0))].filter((id) => id);
  const named = own.map((id) => OWN_GOALS[id] ?? String(id)).sort();
  const noted = readJson(path.join(SOURCES, 'scenarios.json'))
    .items.filter((x: any) => x.ownGoals)
    .map((x: any) => x.id)
    .sort();
  if (String(named) !== String(noted))
    throw new Error(`fan-goals: 목표를 따로 정하는 시나리오가 다름. 출처 ${named}, 우리 ${noted}`);
  const items = cal.routes
    .filter((r: any) => !r.scenario)
    .map((r: any) => ({
      character: r.chara as number,
      goals: (cal.objectives[r.race_set] as any[])
        .filter((o) => o.cond === FAN_GOAL)
        .map((o) => ({ turn: o.turn as number, fans: o.value as number }))
        .sort((a, b) => a.turn - b.turn),
    }))
    .filter((x: any) => x.goals.length)
    .sort((a: any, b: any) => a.character - b.character);
  const out: FanGoalsSource = {
    source: 'https://gametora.com/ko/umamusume/characters',
    collectedAt: todayKst(),
    items,
  };
  const file = path.join(SOURCES, 'fan-goals.json');
  writeFile(file, stringify(out, true));
  console.log(`fan-goals: 육성마 ${items.length} → ${file}`);
}
