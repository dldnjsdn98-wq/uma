/** 오프라인 리플레이 검증의 표를 표준 출력으로 낸다. 쓰는 법은 README.md */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, readFolder } from './compare.ts';
import { loadGameData } from './names.ts';
import {
  errorText,
  fromResults,
  readAssistRuns,
  replayReport,
  replaySummary,
} from './skydive-replay.ts';

const [target] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
// pnpm은 이 패키지 폴더에서 돌린다: 준 경로는 부른 곳에서 센다
const from = target
  ? path.resolve(process.env['INIT_CWD'] ?? '.', target)
  : fileURLToPath(new URL('../data/', import.meta.url));

async function readRuns() {
  if (from.endsWith('.json')) return readAssistRuns(await readFile(from, 'utf8'));
  const source = await readFolder(from);
  return fromResults((await compare(source, await loadGameData())).results);
}

try {
  const runs = await readRuns();
  const summary = replaySummary(runs);
  if (runs.length) process.stdout.write(`${replayReport(summary)}\n`);
  else console.error('읽을 기록이 없음');
  // 결측과 이상한 값은 기록의 문제라 알리기만 한다
  process.exitCode = !runs.length ? 2 : summary.rules.length ? 1 : 0;
} catch (e) {
  console.error(errorText(e));
  process.exitCode = 2;
}
