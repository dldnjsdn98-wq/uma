/** 폴더 하나를 읽어 견준다. CSV 여섯 개와 영상 한 편에 하나인 CSV를 모두 받는다 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { checkRun } from './check.ts';
import { FILE_NAMES } from './format.ts';
import type { Context } from './input.ts';
import { judgeEvent, judgeTurn, type EventJudged, type TurnJudged } from './judge.ts';
import type { GameData } from './names.ts';
import { isVideoFile, readVideo } from './read-video.ts';
import { readRuns, type Files } from './read.ts';
import type { Problem, Run } from './run.ts';
import { timelineOf } from './timeline.ts';

export interface RunResult {
  run: Run;
  problems: Problem[];
  turns: TurnJudged[];
  /** 실제로 나간 레이스를 출주표로 넣고 견준 것 */
  withEntries: TurnJudged[];
  events: EventJudged[];
}
export interface Source {
  tables: Files;
  /** 파일 이름(확장자 없이) → 내용 */
  videos: ReadonlyMap<string, string>;
}

export async function readFolder(dir: string): Promise<Source> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.csv')).sort();
  const tables: Files = {};
  const videos = new Map<string, string>();
  for (const file of names) {
    // 맥에서 올린 파일은 한글 이름이 풀어져 있다
    const name = path.basename(file, '.csv').normalize('NFC');
    const text = await readFile(path.join(dir, file), 'utf8');
    const table = FILE_NAMES.find((n) => n === name);
    if (table) tables[table] = text;
    else if (isVideoFile(text)) videos.set(name, text);
  }
  return { tables, videos };
}

/** 규칙을 고칠 때 보지 않고 떼어 두는 육성(다섯에 하나). 번호로 정해, 자료를 더해도 이미 떼어 둔 것은 그대로다 */
export const isHeldOut = ({ id }: Pick<Run, 'id'>) => {
  const n = Number(/\d+/.exec(id)?.[0] ?? 0);
  return n > 0 && n % 5 === 0;
};

async function compareRun(run: Run, data: GameData, problems: Problem[]): Promise<RunResult> {
  const cards = run.events.flatMap((e) => (e.card?.kind === 'support' ? [e.card.id] : []));
  const extra = [...new Set(cards)].filter((id) => !run.supports.includes(id));
  const titles = run.events.map((e) => e.title);
  const context: Context = {
    run,
    timeline: timelineOf(run),
    events: await data.events([...run.supports, ...extra], run.trainee, titles),
    data,
    entries: false,
  };
  const turns = (c: Context) => run.turns.map((_, k) => judgeTurn(c, k));
  return {
    run,
    problems: [...problems.filter((p) => p.run === run.id), ...checkRun(context)],
    turns: turns(context),
    withEntries: turns({ ...context, entries: true }),
    events: context.timeline.events.map((_, k) => judgeEvent(context, k)),
  };
}

export async function compare(
  { tables, videos }: Source,
  data: GameData,
  /** 이 육성만 */
  only: (run: Run) => boolean = () => true,
  /** 목표 스탯을 모르는 본육성은 끝났을 때의 스탯을 목표로 본다 */
  finalAsTarget = false,
): Promise<{ results: RunResult[]; problems: Problem[]; left: number }> {
  const read = Object.keys(tables).length
    ? readRuns(tables, data.names)
    : { runs: [], problems: [] };
  const seen = [...videos].map(([id, text]) => readVideo(id, text, data.names));
  const runs = [...read.runs, ...seen.flatMap((v) => v.run ?? [])];
  const problems = [...read.problems, ...seen.flatMap((v) => v.problems)];
  const wanted = runs
    .filter(only)
    .map((r) =>
      finalAsTarget && r.purpose !== 'factor' ? { ...r, targets: r.targets ?? r.final } : r,
    );
  const results: RunResult[] = [];
  for (const run of wanted) results.push(await compareRun(run, data, problems));
  const ids = new Set(runs.map((r) => r.id));
  return {
    results,
    problems: problems.filter((p) => p.run === null || !ids.has(p.run)),
    left: runs.length - wanted.length,
  };
}
