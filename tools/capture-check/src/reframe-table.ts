/**
 * 화면마다 화면비를 바꿔 읽은 표(T24). 오래 걸려(약 10분) CI에서는 `reframe.test.ts`가 일부만 본다.
 *   pnpm --filter @uma/tool-capture-check reframe [-- 화면 이름의 일부]
 */
import { nodeOcr } from './harness.ts';
import { CASES, measure, TARGETS } from './reframe-read.ts';

const only = process.argv.slice(2).find((a) => a !== '--');
const names = Object.keys(TARGETS);
const ocr = nodeOcr();
const notes: string[] = [];
console.log(`| 화면 | ${names.join(' | ')} |\n|---|${names.map(() => '---|').join('')}`);
for (const c of CASES.filter((x) => !only || x.name.includes(only))) {
  const got = await measure(c, names, ocr);
  const cells = names.map((n) => {
    const m = got[n]!;
    for (const [what, list] of [
      ['못 읽음', m.missing],
      ['틀림', m.wrong],
    ] as const)
      if (list.length) notes.push(`- ${c.name} ${n} ${what}: ${list.join(', ')}`);
    const kinds = m.kinds < m.runs ? `화면 ${m.kinds}/${m.runs}, ` : '';
    const wrong = m.wrong.length ? `, 틀림 ${m.wrong.length}` : '';
    return `${kinds}${m.same}/${m.same + m.missing.length + m.wrong.length}${wrong}`;
  });
  console.log(`| ${c.name} | ${cells.join(' | ')} |`);
}
console.log(`\n${notes.join('\n')}`);
await ocr.dispose();
