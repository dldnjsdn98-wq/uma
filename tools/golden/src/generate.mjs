/**
 * legacy 엔진으로 회귀 기준값(골든 파일)을 만든다.
 *
 *   node tools/golden/src/generate.mjs           # fixtures/golden/*.json 생성
 *   node tools/golden/src/generate.mjs --check   # 다시 계산해 커밋된 파일과 비교
 *
 * - 저장소에서 legacy/를 실행하는 곳은 이 도구뿐이다(새 코드에서 import 금지 규칙의 예외: 기준값 생성 전용).
 * - 입력은 legacy/dist/data(현행 데이터)와 고정 시드 난수로 만든 시나리오다. 시각·환경에 의존하지 않는다.
 * - 각 파일은 { meta, cases } 형태이고, case에는 새 구현이 같은 입력을 재구성할 수 있도록 입력(id 등)을 함께 담는다.
 */
import { createHash } from 'node:crypto';
import { affinityCases } from './engine/affinity.mjs';
import { budgetCases, hanshinBudgetCases } from './engine/budget.mjs';
import { conditionCases } from './engine/conditions.mjs';
import { deckCases } from './engine/deck.mjs';
import { factorCases } from './engine/factors.mjs';
import { lineageCases } from './engine/lineage.mjs';
import { writeOrCompare } from './lib/output.mjs';

const check = process.argv.includes('--check');

/** 파일 → 만드는 함수. 순서가 index.json의 순서다 */
const FILES = [
  ['affinity.json', affinityCases],
  ['conditions.json', conditionCases],
  ['mckp.json', budgetCases],
  ['mckp-hanshin.json', hanshinBudgetCases],
  ['balanced-deck.json', deckCases],
  ['factor-evaluation.json', factorCases],
  ['lineage-search.json', lineageCases],
];

const texts = [];
for (const [file, make] of FILES) texts.push([file, JSON.stringify(await make()) + '\n']);
const index = texts.map(([file, text]) => ({
  file,
  bytes: Buffer.byteLength(text),
  sha256: createHash('sha256').update(text).digest('hex'),
}));
texts.push(['index.json', JSON.stringify({ files: index }, null, 2) + '\n']);

const differs = writeOrCompare(texts, check);
for (const file of differs) console.error(`다름: fixtures/golden/${file}`);
if (differs.length) process.exit(1);
for (const f of index)
  console.log(`golden${check ? ' check' : ''}: ${f.file} ${(f.bytes / 1024).toFixed(1)}KB`);
