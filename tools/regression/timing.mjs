/** timing.sh가 남긴 세 번씩의 값을 "항목 | 기준 | 비교" 표로 적는다: node timing.mjs <결과 폴더> */
import fs from 'node:fs';
import path from 'node:path';
import { e2eTests } from './read.mjs';

const out = process.argv[2];
const rows = new Map();
const add = (name, side, value) => {
  if (!rows.has(name)) rows.set(name, { base: [], head: [] });
  rows.get(name)[side].push(value);
};
for (const side of ['base', 'head'])
  for (const i of [1, 2, 3]) {
    for (const t of e2eTests(path.join(out, `perf-${side}-${i}.json`)))
      for (const a of t.annotations) if (a.type === 'perf') add(...splitLast(a.description, side));
    const table = fs.readFileSync(path.join(out, `capture-${side}-${i}.log`), 'utf8');
    for (const line of table.split('\n').filter((l) => l.startsWith('| 합성'))) {
      const cells = line.split('|').map((c) => c.trim());
      add(`인식 ${cells[2]}(중앙/최대 ms)`, side, cells.at(-2));
    }
  }
/** "이름: 123ms" → [이름, side, 123ms] */
function splitLast(text, side) {
  const at = text.lastIndexOf(': ');
  return [text.slice(0, at), side, text.slice(at + 2)];
}
const lines = ['| 항목 | 기준 | 비교 |', '|---|---|---|'];
for (const [name, v] of rows)
  lines.push(`| ${name} | ${v.base.join(', ') || '없음'} | ${v.head.join(', ') || '없음'} |`);
process.stdout.write(`${lines.join('\n')}\n`);
