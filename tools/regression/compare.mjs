/**
 * measure.sh 결과 두 개를 비교해 다른 것만 적는다: node tools/regression/compare.mjs <기준 결과> <비교 결과>
 * 판단은 사람이 한다. 의도한 변경인지 확인하고 PR에 적는다.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { e2eTests, readJson } from './read.mjs';

const [base, head] = process.argv.slice(2);
const sharp = createRequire(new URL('../golden/', import.meta.url))('sharp');
const print = (s = '') => process.stdout.write(`${s}\n`);
const both = (f) => [f(base), f(head)];
const text = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');
const title = (t) => print(`\n## ${t}`);
/** 줄 묶음의 차이(개수까지). 같으면 "같음" */
function diffLines(a, b, limit = 60) {
  const count = (list) => list.reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map());
  const [x, y] = [count(a), count(b)];
  const out = [];
  for (const k of new Set([...x.keys(), ...y.keys()])) {
    const [n, m] = [x.get(k) ?? 0, y.get(k) ?? 0];
    if (n !== m) out.push(`${n > m ? '-' : '+'} ${k}`);
  }
  if (!out.length) return print(`같음(${a.length}줄)`);
  for (const l of out.slice(0, limit)) print(l);
  if (out.length > limit) print(`… 외 ${out.length - limit}줄`);
}

title('단계');
print(`기준 ${text(base, 'commit').trim()} / 비교 ${text(head, 'commit').trim()}`);
diffLines(
  ...both((d) =>
    text(d, 'summary')
      .trim()
      .split('\n')
      .map((l) => l.replace(/ \d+s$/, ''))
      .sort(),
  ),
);

title('단위 테스트');
{
  const names = (d) =>
    readJson(path.join(d, 'unit.json')).testResults.flatMap((f) =>
      f.assertionResults.map((t) => ({ name: t.fullName, status: t.status })),
    );
  const [a, b] = both(names);
  print(`${a.length}개 → ${b.length}개`);
  const left = new Map();
  for (const t of b) left.set(t.name, (left.get(t.name) ?? 0) + 1);
  const lost = a.filter((t) => {
    const n = left.get(t.name) ?? 0;
    left.set(t.name, n - 1);
    return n <= 0;
  });
  print(`사라진 테스트 ${lost.length}개`);
  for (const t of lost) print(`- ${t.name}`);
  for (const t of b) if (t.status === 'failed') print(`실패: ${t.name}`);
  // 통과하던 테스트가 건너뛰기로 바뀐 것도 잡는다
  const passed = new Set(a.filter((t) => t.status === 'passed').map((t) => t.name));
  for (const t of b)
    if (t.status !== 'passed' && t.status !== 'failed' && passed.has(t.name))
      print(`통과 → ${t.status}: ${t.name}`);
}

title('e2e');
{
  const [a, b] = both((d) => e2eTests(path.join(d, 'e2e.json')));
  print(`${a.length}개 → ${b.length}개`);
  diffLines(...[a, b].map((l) => l.map((t) => `${t.status} ${t.key}`)));
}

title('의존 규칙 위반 · 모듈 순환 · 패키지 순환');
for (const dir of [base, head]) {
  const { modules, summary } = readJson(path.join(dir, 'deps.json'));
  const graph = {};
  const packages = {};
  const packageOf = (p) => /^(packages\/features\/[^/]+|(packages|apps|tools)\/[^/]+)/.exec(p)?.[0];
  for (const m of modules)
    for (const d of m.dependencies) {
      (graph[m.source] ??= new Set()).add(d.resolved);
      const [from, to] = [packageOf(m.source), packageOf(d.resolved)];
      if (from && to && from !== to) (packages[from] ??= new Set()).add(to);
    }
  const [a, b] = [cycles(graph), cycles(packages)];
  print(`${summary.violations.length} · ${a.length} · ${b.length} (모듈 ${modules.length}개)`);
  for (const c of [...a, ...b]) print(`  ${c.join(' → ')}`);
}
/** 서로 오갈 수 있는 묶음(강한 연결 요소) 중 둘 이상인 것 */
function cycles(graph) {
  const index = new Map();
  const low = new Map();
  const stack = [];
  const found = [];
  const visit = (n) => {
    index.set(n, index.size);
    low.set(n, index.get(n));
    stack.push(n);
    for (const m of graph[n] ?? []) {
      if (!index.has(m)) visit(m);
      if (stack.includes(m)) low.set(n, Math.min(low.get(n), low.get(m)));
    }
    if (low.get(n) !== index.get(n)) return;
    const group = stack.splice(stack.indexOf(n));
    if (group.length > 1) found.push(group);
  };
  for (const n of Object.keys(graph)) if (!index.has(n)) visit(n);
  return found;
}

title('합성 fixture 해시');
diffLines(...both((d) => text(d, 'fixtures.log').trim().split('\n')));
title('골든 리포트');
for (const f of fs.readdirSync(path.join(base, 'reports')))
  print(`${f}: ${text(base, `reports/${f}`) === text(head, `reports/${f}`) ? '같음' : '다름'}`);
title('비전 기준값');
diffLines(
  ...both((d) =>
    text(d, 'visiongolden.log')
      .split('\n')
      .filter((l) => l.startsWith('legacy'))
      .map((l) => l.replace(/ \(\d+ms\)/, '')),
  ),
);
title('화면 인식표(시간 칸 제외)');
diffLines(
  ...both((d) =>
    text(d, 'capture.log')
      .split('\n')
      .filter((l) => l.startsWith('|'))
      .map((l) => l.replace(/[^|]*\|$/, '')),
  ),
);
title('육성 인식표(시간 줄 제외)');
diffLines(
  ...both((d) =>
    text(d, 'training.log')
      .split('\n')
      .filter((l) => l.startsWith('|') && !l.includes('프레임당 ms')),
  ),
);
title('번들 크기');
diffLines(...both((d) => text(d, 'bundle.log').trim().split('\n')));

for (const kind of ['web', 'desktop']) {
  title(`화면 ${kind}`);
  await compareScreens(path.join(base, kind), path.join(head, kind));
  print('콘솔 기록');
  diffLines(...both((d) => text(d, `${kind}/console.log`).split('\n').filter(Boolean)));
}
/** 색 차이 합이 12를 넘는 픽셀 수와, 접근성 트리(글자·구조)가 같은지 */
async function compareScreens(a, b) {
  const [x, y] = [a, b].map((d) => new Set(fs.readdirSync(d).filter((f) => f.endsWith('.png'))));
  const all = [...new Set([...x, ...y])].sort();
  let same = 0;
  for (const f of all) {
    if (!x.has(f) || !y.has(f)) {
      print(`${x.has(f) ? '기준에만' : '비교에만'} ${f}`);
      continue;
    }
    const [p, q] = await Promise.all(
      [a, b].map((d) =>
        sharp(path.join(d, f)).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
      ),
    );
    const sameTree = text(a, f.replace('.png', '.txt')) === text(b, f.replace('.png', '.txt'));
    if (p.data.length !== q.data.length) {
      print(`${f}: 크기 다름`);
      continue;
    }
    let pixels = 0;
    for (let i = 0; i < p.data.length; i += 3) {
      const d = [0, 1, 2].reduce((n, k) => n + Math.abs(p.data[i + k] - q.data[i + k]), 0);
      if (d > 12) pixels++;
    }
    if (!pixels && sameTree) same++;
    else print(`${f}: ${pixels}픽셀, 글자·구조 ${sameTree ? '같음' : '다름'}`);
  }
  print(`같음 ${same}/${all.length}장`);
}
