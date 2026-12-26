/** 견준 표를 표준 출력으로 낸다. 쓰는 법은 README.md */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, isHeldOut, readFolder } from './compare.ts';
import { loadGameData } from './names.ts';
import { report } from './report.ts';

const args = process.argv.slice(2).filter((a) => a !== '--');
const has = (flag: string) => args.includes(flag);
const [folder] = args.filter((a) => !a.startsWith('--'));
const dir = folder
  ? // pnpm은 이 패키지 폴더에서 돌린다: 준 경로는 부른 곳에서 센다
    path.resolve(process.env['INIT_CWD'] ?? '.', folder)
  : fileURLToPath(new URL('../data/', import.meta.url));

const source = await readFolder(dir);
if (!source.videos.size && !Object.keys(source.tables).length) {
  console.error(`읽을 CSV가 없음: ${dir}`);
  process.exit(1);
}
const held = has('--held-out');
const finalAsTarget = has('--final-as-target');
const { results, problems, left } = await compare(
  source,
  await loadGameData(),
  (run) => has('--all') || isHeldOut(run) === held,
  finalAsTarget,
);
process.stdout.write(
  `${report(results, problems, { left, held, finalAsTarget, detail: has('--detail') })}\n`,
);
