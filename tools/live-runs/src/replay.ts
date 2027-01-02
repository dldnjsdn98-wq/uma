/** 오프라인 리플레이 검증의 표를 표준 출력으로 낸다. 쓰는 법은 README.md */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, readFolder } from './compare.ts';
import { loadGameData } from './names.ts';
import { fromResults, readAssistRuns, replayReport, replaySummary } from './skydive-replay.ts';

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
  if (!runs.length) throw new Error('읽을 기록이 없음');
  const summary = replaySummary(runs);
  process.stdout.write(`${replayReport(summary)}\n`);
  // 결측과 이상한 값은 기록의 문제라 알리기만 한다
  if (summary.rules.length) process.exitCode = 1;
} catch (e) {
  // 오류의 글에는 PC의 경로가 들어 있을 수 있다
  const code = (e as NodeJS.ErrnoException).code;
  console.error(
    `${path.basename(from)}: ${code ? `읽지 못함(${code})` : e instanceof Error ? e.message : String(e)}`,
  );
  process.exitCode = 2;
}
